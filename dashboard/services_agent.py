import csv
import io
import json
import logging
import re
from collections import Counter, defaultdict
from html import unescape

from django.conf import settings
from openai import OpenAI

from facilities.models import Facility, MedicalDesert
from insights.services_genie import DatabricksGenieService
from upload.models import UploadJob
from upload.pipeline_modes import PIPELINE_MODE_IDP_DOCUMENTS, PIPELINE_MODE_STRUCTURED_CSV, classify_upload
from upload.services_queue import create_direct_upload, create_pending_request
from workspace.services import user_has_permission

logger = logging.getLogger(__name__)


class DashboardAgentService:
    CORE_PIPELINE_FIELDS = {
        "uniqueid": {"label": "unique_id", "importance": "critical", "description": "Stable facility identifier used for dedupe and joins."},
        "name": {"label": "name", "importance": "critical", "description": "Primary facility label used throughout the gold and vector layers."},
        "sourceurl": {"label": "source_url", "importance": "important", "description": "Used as a fallback when deriving facility IDs."},
        "addressstateorregion": {"label": "address_stateOrRegion", "importance": "important", "description": "Required for region normalization, desert summaries, and maps."},
        "addresscity": {"label": "address_city", "importance": "important", "description": "Improves facility summaries and retrieval context."},
        "specialties": {"label": "specialties", "importance": "helpful", "description": "Parsed into arrays and used in full_text enrichment."},
        "procedure": {"label": "procedure", "importance": "helpful", "description": "Parsed into arrays and used in full_text enrichment."},
        "equipment": {"label": "equipment", "importance": "helpful", "description": "Parsed into arrays and used in full_text enrichment."},
        "capability": {"label": "capability", "importance": "helpful", "description": "Parsed into arrays and used in full_text enrichment."},
        "yearestablished": {"label": "yearEstablished", "importance": "helpful", "description": "Safely cast to integer in silver cleaning."},
        "area": {"label": "area", "importance": "helpful", "description": "Safely cast to integer in silver cleaning."},
        "numberdoctors": {"label": "numberDoctors", "importance": "helpful", "description": "Safely cast to integer in silver cleaning."},
        "capacity": {"label": "capacity", "importance": "helpful", "description": "Safely cast to integer in silver cleaning."},
        "acceptsvolunteers": {"label": "acceptsVolunteers", "importance": "helpful", "description": "Normalized to boolean in silver cleaning."},
    }
    ARRAY_FIELDS = {"specialties", "procedure", "equipment", "capability", "phone_numbers", "websites", "affiliationTypeIds", "countries"}
    INT_FIELDS = {"yearEstablished", "area", "numberDoctors", "capacity"}
    BOOL_FIELDS = {"acceptsVolunteers"}
    CLEANING_CAPABILITIES = [
        "Bronze ingest sanitizes column names automatically and preserves extra columns.",
        "Silver cleaning can parse list-like text fields for specialties, procedure, equipment, capability, phone numbers, websites, affiliations, and countries.",
        "Silver cleaning safely casts yearEstablished, area, numberDoctors, and capacity to integers when possible.",
        "Silver cleaning normalizes acceptsVolunteers to boolean values.",
        "The pipeline can derive unique_id from source_url and name when unique_id is missing.",
        "The pipeline fills Ghana and GH defaults for address_country and address_countryCode when they are missing.",
        "The pipeline normalizes region names and city capitalization before gold analytics are built.",
    ]
    DOCUMENT_PIPELINE_CAPABILITIES = [
        "Raw documents are routed into the Databricks IDP pipeline runner instead of the CSV bronze ingest.",
        "Bronze document ingest performs best-effort text extraction for TXT, MD, HTML, DOCX, and PDF sources.",
        "The IDP path extracts entities and claims, verifies them, and only promotes usable evidence into gold outputs.",
    ]
    DOCUMENT_DOMAIN_KEYWORDS = {
        "address",
        "ambulance",
        "capability",
        "care",
        "clinic",
        "clinical",
        "department",
        "diagnostic",
        "doctor",
        "emergency",
        "equipment",
        "facility",
        "ghana",
        "health",
        "healthcare",
        "hospital",
        "laboratory",
        "medical",
        "medicine",
        "ngo",
        "nurse",
        "outpatient",
        "patient",
        "pharmacy",
        "physician",
        "procedure",
        "region",
        "service",
        "specialist",
        "specialty",
        "surgery",
        "treatment",
        "volunteer",
        "ward",
    }
    DOCUMENT_DOMAIN_PHRASES = {
        "address line",
        "facility identifier",
        "facility type",
        "health centre",
        "health center",
        "medical centre",
        "medical center",
        "organization name",
        "pulseon facility identifier",
        "pulseon synthetic source document",
        "recorded as a facility",
        "teaching hospital",
        "district hospital",
        "regional hospital",
        "health service",
        "medical services",
        "clinical services",
        "emergency department",
        "listed location",
        "out patient",
        "out-patient",
        "in patient",
        "in-patient",
        "source page",
        "specialties noted",
        "unique id",
    }
    DOCUMENT_OFF_DOMAIN_KEYWORDS = {
        "bachelor",
        "candidate",
        "curriculum",
        "cv",
        "developer",
        "education",
        "employment",
        "engineer",
        "experience",
        "github",
        "internship",
        "linkedin",
        "portfolio",
        "project",
        "resume",
        "skills",
        "university",
    }
    WORKFLOW_ROUTES = {
        "answer_dashboard_question": "dashboard_ops",
        "analyze_attached_file": "file_readiness_review",
        "queue_upload_request": "approval_queue",
        "direct_upload": "direct_databricks_run",
        "clarify": "clarification",
        "answer_review_question": "admin_review_guidance",
        "approve_request": "admin_approval_action",
        "reject_request": "admin_rejection_action",
    }

    @classmethod
    def build_embedded_file_review(cls, file_obj):
        if not file_obj:
            return None

        file_profile = cls._profile_uploaded_file(file_obj)
        compatibility_report = cls._compatibility_for_profile(file_profile) if file_profile else None
        evidence_snapshot = (
            cls._build_existing_evidence_snapshot(file_obj, file_profile)
            if file_profile and file_profile.get("profile_mode") == "csv"
            else None
        )

        return {
            "answer": cls._summarize_embedded_file_review(file_profile, compatibility_report, evidence_snapshot),
            "quality_report": file_profile,
            "pipeline_compatibility": compatibility_report,
            "existing_evidence_snapshot": evidence_snapshot,
        }

    def __init__(self, user):
        self.user = user
        self.client = OpenAI(
            api_key=settings.DATABRICKS_TOKEN,
            base_url=f"{settings.DATABRICKS_HOST}/serving-endpoints",
        )
        self.model = settings.DATABRICKS_SERVING_MODEL
        self.genie = None
        self.genie_init_error = None
        try:
            self.genie = DatabricksGenieService.from_settings()
        except Exception as exc:
            self.genie_init_error = str(exc)

    @staticmethod
    def _normalize_field_name(value: str):
        return re.sub(r"[^a-z0-9]", "", (value or "").lower())

    @classmethod
    def _profile_uploaded_file(cls, file_obj):
        if not file_obj:
            return None

        routing = classify_upload(getattr(file_obj, "name", ""))
        if routing["pipeline_mode"] == PIPELINE_MODE_STRUCTURED_CSV:
            return cls._profile_csv(file_obj)
        return cls._profile_document(file_obj, routing)

    @staticmethod
    def _extract_json_object(text: str):
        if not text:
            return {}

        stripped = text.strip()
        try:
            return json.loads(stripped)
        except json.JSONDecodeError:
            pass

        start = stripped.find("{")
        end = stripped.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise ValueError("No JSON object found in model output.")
        return json.loads(stripped[start : end + 1])

    def _build_dashboard_context(self):
        total_hospitals = Facility.objects.count()
        regions_at_risk = MedicalDesert.objects.filter(is_medical_desert=True).count()
        critical_gaps = Facility.objects.filter(suspicious_capability_flag=True).count()

        avg_score_qs = Facility.objects.exclude(readiness_score__isnull=True)
        avg_value = (
            round(sum(item.readiness_score for item in avg_score_qs) / avg_score_qs.count(), 2)
            if avg_score_qs.exists()
            else 0
        )

        recent_alerts = []
        seen_alerts = set()
        for facility in Facility.objects.filter(suspicious_capability_flag=True).order_by("readiness_score", "name"):
            city = self._normalize_text_value(facility.address_city)
            region = self._normalize_text_value(facility.address_stateOrRegion)
            dedupe_key = (facility.name or "").strip().lower(), city or "", region or ""
            if dedupe_key in seen_alerts:
                continue
            seen_alerts.add(dedupe_key)
            recent_alerts.append({
                "title": f"Capability risk: {facility.name}",
                "facility_id": facility.unique_id,
                "facility_name": facility.name,
                "city": city,
                "region": region,
                "risk_level": self._normalize_text_value(facility.risk_level) or "critical",
                "readiness_score": facility.readiness_score,
                "verified_claim_count": int((facility.verification_summary or {}).get("verified_claim_count") or 0),
                "total_claim_count": int((facility.verification_summary or {}).get("total_claims") or 0),
            })
            if len(recent_alerts) >= 5:
                break

        upload_qs = UploadJob.objects.all().order_by("-created_at")
        if not user_has_permission(self.user, "upload:approve"):
            upload_qs = upload_qs.filter(requested_by=self.user)

        upload_counts = Counter(upload_qs.values_list("status", flat=True))
        recent_uploads = [
            {
                "file_name": job.original_name,
                "status": job.status,
                "approval_status": job.approval_status,
                "updated_at": job.updated_at.isoformat(),
            }
            for job in upload_qs[:5]
        ]

        return {
            "total_hospitals": total_hospitals,
            "regions_at_risk": regions_at_risk,
            "critical_gaps": critical_gaps,
            "avg_healthcare_score": avg_value,
            "recent_alerts": recent_alerts,
            "upload_status_counts": dict(upload_counts),
            "recent_uploads": recent_uploads,
            "permissions": {
                "can_request_upload": user_has_permission(self.user, "upload:create"),
                "can_approve_upload": user_has_permission(self.user, "upload:approve"),
                "can_view_upload_history": user_has_permission(self.user, "upload:history:view"),
            },
        }

    @staticmethod
    def _profile_csv(file_obj):
        if not file_obj:
            return None

        raw_bytes = file_obj.read()
        file_obj.seek(0)

        decoded = raw_bytes.decode("utf-8-sig", errors="replace")
        sample = decoded[:65536]

        try:
            dialect = csv.Sniffer().sniff(sample)
        except csv.Error:
            dialect = csv.excel

        reader = csv.DictReader(io.StringIO(decoded), dialect=dialect)
        columns = [column.strip() for column in (reader.fieldnames or []) if column and column.strip()]

        row_count = 0
        duplicate_rows = 0
        empty_cells = 0
        missing_by_column = Counter()
        preview_rows = []
        seen_rows = set()

        for row in reader:
            normalized_row = {column: (row.get(column) or "").strip() for column in columns}
            row_count += 1

            if len(preview_rows) < 3:
                preview_rows.append(normalized_row)

            signature = tuple(normalized_row.get(column, "") for column in columns)
            if signature in seen_rows:
                duplicate_rows += 1
            elif row_count <= 10000:
                seen_rows.add(signature)

            for column, value in normalized_row.items():
                if value == "":
                    empty_cells += 1
                    missing_by_column[column] += 1

        warnings = []
        if not columns:
            warnings.append("No header row was detected in the CSV.")
        if row_count == 0:
            warnings.append("The file does not contain any data rows.")
        if duplicate_rows:
            warnings.append(f"{duplicate_rows} duplicate rows were detected in the uploaded sample.")

        missing_columns = []
        for column in columns:
            missing_count = int(missing_by_column.get(column, 0))
            ratio = round((missing_count / row_count), 3) if row_count else 0
            missing_columns.append(
                {
                    "column": column,
                    "missing_count": missing_count,
                    "missing_ratio": ratio,
                }
            )

        missing_columns.sort(key=lambda item: item["missing_ratio"], reverse=True)

        sanitized_mapping = {}
        for column in columns:
            sanitized_mapping[column] = DashboardAgentService._normalize_field_name(column)

        sanitized_columns = list(sanitized_mapping.values())

        return {
            "profile_mode": "csv",
            "pipeline_mode": PIPELINE_MODE_STRUCTURED_CSV,
            "file_name": file_obj.name,
            "file_size_bytes": len(raw_bytes),
            "row_count": row_count,
            "column_count": len(columns),
            "columns": columns,
            "sanitized_columns": sanitized_columns,
            "column_name_mapping": sanitized_mapping,
            "empty_cells": empty_cells,
            "duplicate_rows": duplicate_rows,
            "preview_rows": preview_rows,
            "column_metrics": missing_columns,
            "top_missing_columns": missing_columns[:8],
            "warnings": warnings,
        }

    @classmethod
    def _extract_readable_document_text(cls, raw_bytes, extension):
        if extension not in {".txt", ".md", ".html", ".htm"}:
            return ""

        decoded = raw_bytes.decode("utf-8-sig", errors="replace")
        if extension in {".html", ".htm"}:
            decoded = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", decoded)
            decoded = re.sub(r"(?s)<[^>]+>", " ", decoded)
            decoded = unescape(decoded)

        return re.sub(r"\s+", " ", decoded).strip()

    @classmethod
    def _score_document_domain_fit(cls, text, file_name):
        normalized = re.sub(r"[^a-z0-9\s-]", " ", f"{file_name or ''} {text or ''}".lower())
        normalized = re.sub(r"\s+", " ", normalized).strip()
        words = set(normalized.split())

        keyword_hits = sorted(cls.DOCUMENT_DOMAIN_KEYWORDS & words)
        phrase_hits = sorted(phrase for phrase in cls.DOCUMENT_DOMAIN_PHRASES if phrase in normalized)
        off_domain_hits = sorted(cls.DOCUMENT_OFF_DOMAIN_KEYWORDS & words)

        raw_score = min(100, (len(keyword_hits) * 9) + (len(phrase_hits) * 16))
        penalty = min(70, len(off_domain_hits) * 12)
        score = max(0, raw_score - penalty)

        if phrase_hits and keyword_hits:
            status = "strong_match" if score >= 45 else "partial_match"
        elif score >= 35:
            status = "partial_match"
        elif off_domain_hits and score < 25:
            status = "off_domain"
        else:
            status = "unknown"

        return {
            "score": int(score),
            "status": status,
            "matched_terms": (phrase_hits + keyword_hits)[:12],
            "off_domain_terms": off_domain_hits[:12],
        }

    @classmethod
    def _profile_document(cls, file_obj, routing):
        raw_bytes = file_obj.read()
        file_obj.seek(0)

        extension = routing.get("extension") or ""
        document_type = extension.lstrip(".").upper() or "DOCUMENT"
        warnings = []
        preview_text = None
        readable_text = cls._extract_readable_document_text(raw_bytes, extension)

        if len(raw_bytes) == 0:
            warnings.append("The uploaded document is empty, so the IDP pipeline will not be able to extract evidence from it.")

        if extension in {".txt", ".md", ".html", ".htm"}:
            preview_text = readable_text[:500] or None
            if not preview_text:
                warnings.append("The uploaded document has almost no readable text, so extraction quality may be weak.")
        elif extension in {".pdf", ".docx"}:
            warnings.append(
                "This document will use best-effort text extraction in Databricks. Pulsly cannot fully verify the content domain locally for PDFs or DOCX files, especially if they are scanned or image-heavy."
            )

        domain_profile = cls._score_document_domain_fit(readable_text, file_obj.name)
        if extension in {".pdf", ".docx"} and not readable_text:
            domain_profile = {
                **domain_profile,
                "status": "unverified",
                "score": 35,
            }

        return {
            "profile_mode": "document",
            "pipeline_mode": PIPELINE_MODE_IDP_DOCUMENTS,
            "file_name": file_obj.name,
            "file_size_bytes": len(raw_bytes),
            "document_type": document_type,
            "pipeline_path_label": routing.get("pipeline_label"),
            "text_preview": preview_text,
            "document_domain_score": domain_profile["score"],
            "document_domain_status": domain_profile["status"],
            "document_domain_terms": domain_profile["matched_terms"],
            "document_off_domain_terms": domain_profile["off_domain_terms"],
            "document_validation_summary": (
                f"{domain_profile['status']} domain fit "
                f"({domain_profile['score']}/100); "
                f"matched: {', '.join(domain_profile['matched_terms'][:6]) or 'none'}; "
                f"off-domain: {', '.join(domain_profile['off_domain_terms'][:6]) or 'none'}"
            ),
            "row_count": 0,
            "column_count": 0,
            "columns": [],
            "sanitized_columns": [],
            "column_name_mapping": {},
            "empty_cells": 0,
            "duplicate_rows": 0,
            "preview_rows": [],
            "column_metrics": [],
            "top_missing_columns": [],
            "warnings": warnings,
        }

    @staticmethod
    def _normalize_text_value(value):
        text = str(value or "").strip()
        if not text:
            return ""
        lowered = text.lower()
        if lowered in {"null", "none", "nan", "n/a"}:
            return ""
        return re.sub(r"\s+", " ", lowered)

    @classmethod
    def _match_existing_facility(cls, row, by_unique_id, by_name_city, by_name_region, by_name_only):
        unique_id = str(row.get("unique_id") or "").strip()
        if unique_id and unique_id in by_unique_id:
            return by_unique_id[unique_id]

        name_key = cls._normalize_text_value(row.get("name"))
        city_key = cls._normalize_text_value(row.get("address_city"))
        region_key = cls._normalize_text_value(row.get("address_stateOrRegion"))

        if name_key and city_key:
            matches = by_name_city.get((name_key, city_key), [])
            if len(matches) == 1:
                return matches[0]

        if name_key and region_key:
            matches = by_name_region.get((name_key, region_key), [])
            if len(matches) == 1:
                return matches[0]

        if name_key:
            matches = by_name_only.get(name_key, [])
            if len(matches) == 1:
                return matches[0]

        return None

    @classmethod
    def _build_existing_evidence_snapshot(cls, file_obj, file_profile):
        if not file_obj or not file_profile:
            return None

        raw_bytes = file_obj.read()
        file_obj.seek(0)

        decoded = raw_bytes.decode("utf-8-sig", errors="replace")
        sample = decoded[:65536]

        try:
            dialect = csv.Sniffer().sniff(sample)
        except csv.Error:
            dialect = csv.excel

        reader = csv.DictReader(io.StringIO(decoded), dialect=dialect)
        columns = [column.strip() for column in (reader.fieldnames or []) if column and column.strip()]
        if not columns:
            return None

        normalized_column_map = {
            column: cls._normalize_field_name(column)
            for column in columns
        }

        facilities = list(
            Facility.objects.all().values(
                "unique_id",
                "name",
                "address_city",
                "address_stateOrRegion",
                "verification_summary",
            )
        )

        if not facilities:
            return {
                "matched_facility_count": 0,
                "facilities_with_verified_claims": 0,
                "facilities_with_weak_claims": 0,
                "facilities_with_unsupported_claims": 0,
                "facilities_with_contradicted_claims": 0,
                "total_verified_claims": 0,
                "total_weakly_supported_claims": 0,
                "total_unsupported_claims": 0,
                "total_contradicted_claims": 0,
                "sample_matches": [],
            }

        by_unique_id = {}
        by_name_city = defaultdict(list)
        by_name_region = defaultdict(list)
        by_name_only = defaultdict(list)

        for facility in facilities:
            facility["verification_summary"] = facility.get("verification_summary") or {}
            by_unique_id[str(facility.get("unique_id") or "").strip()] = facility
            name_key = cls._normalize_text_value(facility.get("name"))
            city_key = cls._normalize_text_value(facility.get("address_city"))
            region_key = cls._normalize_text_value(facility.get("address_stateOrRegion"))

            if name_key:
                by_name_only[name_key].append(facility)
            if name_key and city_key:
                by_name_city[(name_key, city_key)].append(facility)
            if name_key and region_key:
                by_name_region[(name_key, region_key)].append(facility)

        matched_facilities = {}
        inspected_rows = 0

        for raw_row in reader:
            if inspected_rows >= 2500:
                break

            normalized_row = {}
            for original_column in columns:
                normalized_key = normalized_column_map.get(original_column)
                if not normalized_key:
                    continue
                normalized_row[normalized_key] = (raw_row.get(original_column) or "").strip()

            inspected_rows += 1
            match = cls._match_existing_facility(normalized_row, by_unique_id, by_name_city, by_name_region, by_name_only)
            if not match:
                continue
            matched_facilities[match["unique_id"]] = match

        matched_rows = list(matched_facilities.values())
        if not matched_rows:
            return {
                "matched_facility_count": 0,
                "facilities_with_verified_claims": 0,
                "facilities_with_weak_claims": 0,
                "facilities_with_unsupported_claims": 0,
                "facilities_with_contradicted_claims": 0,
                "total_verified_claims": 0,
                "total_weakly_supported_claims": 0,
                "total_unsupported_claims": 0,
                "total_contradicted_claims": 0,
                "sample_matches": [],
            }

        def summary_value(item, key):
            return int((item.get("verification_summary") or {}).get(key) or 0)

        sample_matches = sorted(
            matched_rows,
            key=lambda item: (
                -summary_value(item, "contradicted_claim_count"),
                -summary_value(item, "verified_claim_count"),
                item.get("name") or "",
            ),
        )[:5]

        return {
            "matched_facility_count": len(matched_rows),
            "facilities_with_verified_claims": sum(1 for item in matched_rows if summary_value(item, "verified_claim_count") > 0),
            "facilities_with_weak_claims": sum(1 for item in matched_rows if summary_value(item, "weakly_supported_claim_count") > 0),
            "facilities_with_unsupported_claims": sum(1 for item in matched_rows if summary_value(item, "unsupported_claim_count") > 0),
            "facilities_with_contradicted_claims": sum(1 for item in matched_rows if summary_value(item, "contradicted_claim_count") > 0),
            "total_verified_claims": sum(summary_value(item, "verified_claim_count") for item in matched_rows),
            "total_weakly_supported_claims": sum(summary_value(item, "weakly_supported_claim_count") for item in matched_rows),
            "total_unsupported_claims": sum(summary_value(item, "unsupported_claim_count") for item in matched_rows),
            "total_contradicted_claims": sum(summary_value(item, "contradicted_claim_count") for item in matched_rows),
            "sample_matches": [
                {
                    "unique_id": item.get("unique_id"),
                    "name": item.get("name"),
                    "address_city": item.get("address_city"),
                    "address_stateOrRegion": item.get("address_stateOrRegion"),
                    "verified_claim_count": summary_value(item, "verified_claim_count"),
                    "weakly_supported_claim_count": summary_value(item, "weakly_supported_claim_count"),
                    "unsupported_claim_count": summary_value(item, "unsupported_claim_count"),
                    "contradicted_claim_count": summary_value(item, "contradicted_claim_count"),
                    "top_verified_fields": (item.get("verification_summary") or {}).get("top_verified_fields") or [],
                }
                for item in sample_matches
            ],
        }

    @classmethod
    def _compatibility_for_profile(cls, file_profile):
        service = cls.__new__(cls)
        return cls._assess_pipeline_compatibility(service, file_profile)

    @classmethod
    def _summarize_embedded_file_review(cls, file_profile, compatibility_report, evidence_snapshot=None):
        if not file_profile:
            return "Pulsly could not profile this upload automatically yet. Ask the requester to retry the upload or review the source file manually before approval."

        if file_profile.get("profile_mode") == "document":
            document_type = file_profile.get("document_type") or "document"
            recommendation = (compatibility_report or {}).get("recommended_action")

            if recommendation == "fix_before_upload":
                summary = (
                    f"Pulsly reviewed this {document_type} source and recommends fixing it before approval. "
                    "The Databricks IDP pipeline can only help if the document contains extractable, healthcare-relevant facility evidence."
                )
            elif recommendation == "upload_with_warnings":
                summary = (
                    f"Pulsly reviewed this {document_type} source and it can go through the Databricks IDP pipeline, "
                    "but the admin should approve with caution because relevance or text extraction quality may vary."
                )
            else:
                summary = (
                    f"Pulsly reviewed this {document_type} source and it looks ready for the Databricks IDP document pipeline. "
                    "The raw document path will extract healthcare entities and claims before verification."
                )

            top_issue = None
            if compatibility_report and compatibility_report.get("blocking_issues"):
                top_issue = compatibility_report["blocking_issues"][0]
            elif compatibility_report and compatibility_report.get("warnings"):
                top_issue = compatibility_report["warnings"][0]
            elif file_profile.get("warnings"):
                top_issue = file_profile["warnings"][0]

            if top_issue:
                summary += f" Most important review note: {top_issue}"

            if recommendation == "upload_now":
                summary += " Admin decision: approval is safe."
            elif recommendation == "upload_with_warnings":
                summary += " Admin decision: approval is reasonable if the requester understands the extraction caveat."
            else:
                summary += " Admin decision: reject or request a more readable source before approval."

            return summary

        if not compatibility_report:
            return (
                f"Pulsly reviewed {file_profile['file_name']} and found {file_profile['row_count']} rows across "
                f"{file_profile['column_count']} columns, but it could not determine pipeline readiness automatically."
            )

        recommendation = compatibility_report.get("recommended_action")
        row_count = file_profile.get("row_count", 0)
        column_count = file_profile.get("column_count", 0)

        if recommendation == "upload_now":
            summary = (
                f"Pulsly reviewed this file and it looks ready for the current Databricks pipeline. "
                f"The upload contains {row_count} rows across {column_count} columns, and the core fields used by Pulseon are present."
            )
            if compatibility_report.get("extra_columns"):
                summary += " Extra columns are present, but they should not block ingestion."
        elif recommendation == "upload_with_warnings":
            summary = (
                f"Pulsly reviewed this file and Databricks should still process it, but the admin should approve with caution. "
                f"The file has {row_count} rows across {column_count} columns, and a few quality issues may weaken downstream analytics."
            )
        else:
            summary = (
                f"Pulsly reviewed this file and recommends fixing it before approval. "
                f"The current Databricks pipeline can ingest the CSV, but important fields are weak enough to make the downstream output unreliable."
            )

        top_issue = None
        if compatibility_report.get("blocking_issues"):
            top_issue = compatibility_report["blocking_issues"][0]
        elif compatibility_report.get("recommended_fixes"):
            top_issue = compatibility_report["recommended_fixes"][0]
        elif file_profile.get("warnings"):
            top_issue = file_profile["warnings"][0]

        if top_issue:
            summary += f" Most important review note: {top_issue}"

        if evidence_snapshot and evidence_snapshot.get("matched_facility_count"):
            matched = evidence_snapshot.get("matched_facility_count", 0)
            verified = evidence_snapshot.get("facilities_with_verified_claims", 0)
            contradicted = evidence_snapshot.get("facilities_with_contradicted_claims", 0)
            summary += (
                f" Existing Databricks evidence matched {matched} facility"
                f"{'' if matched == 1 else 'ies'} in this file; {verified} already have verified claim support"
                f" and {contradicted} show contradiction signals."
            )

        if recommendation == "upload_now":
            summary += " Admin decision: approval is safe."
        elif recommendation == "upload_with_warnings":
            summary += " Admin decision: approval is reasonable if the requester understands the highlighted caveats."
        else:
            summary += " Admin decision: reject or request a corrected file before approval."

        return summary

    @classmethod
    def _compose_deterministic_file_review_answer(cls, file_profile, compatibility_report, action_result=None):
        if not file_profile:
            return "I could not profile the current attachment. Please attach the file again so I can review its pipeline readiness."

        action_result = action_result or {}
        file_name = file_profile.get("file_name") or "the attached file"
        profile_mode = file_profile.get("profile_mode")
        compatibility_report = compatibility_report or {}
        recommendation = compatibility_report.get("recommended_action")
        score = compatibility_report.get("readiness_score")
        pipeline_label = compatibility_report.get("pipeline_path_label") or file_profile.get("pipeline_path_label") or "Databricks pipeline"

        if action_result.get("type") == "queued_upload_request":
            return (
                f"I queued \"{file_name}\" for admin approval. It will route to the {pipeline_label}, and you can track the request from the Data Upload page."
            )

        if action_result.get("type") == "direct_upload":
            return (
                f"I started processing \"{file_name}\" through the {pipeline_label}. Monitor the Databricks run and backend sync from the Data Upload page."
            )

        if profile_mode == "document":
            document_type = file_profile.get("document_type") or "document"
            domain_status = str(file_profile.get("document_domain_status") or "unknown").replace("_", " ")
            domain_score = file_profile.get("document_domain_score")
            matched = file_profile.get("document_domain_terms") or []
            off_domain = file_profile.get("document_off_domain_terms") or []

            if recommendation == "upload_now":
                verdict = "This looks suitable for the Databricks IDP document pipeline."
            elif recommendation == "upload_with_warnings":
                verdict = "This can be uploaded with caution, but it should still get admin review before processing."
            elif recommendation == "fix_before_upload":
                verdict = "This should not be uploaded as-is."
            else:
                verdict = "I reviewed the attachment and built a pipeline-readiness profile."

            details = [
                f"I reviewed the current attachment only: \"{file_name}\".",
                f"It is a {document_type} source for the {pipeline_label}.",
                f"Readiness: {score if score is not None else '-'} / 100.",
                f"Domain fit: {domain_status} ({domain_score if domain_score is not None else '-'} / 100).",
            ]
            if matched:
                details.append(f"Healthcare/evidence signals found: {', '.join(matched[:8])}.")
            if off_domain:
                details.append(f"Off-domain signals found: {', '.join(off_domain[:6])}.")

            next_step = (
                "I did not send it for processing because your message was a review question. "
                "If you want to submit it, say exactly: queue this for approval."
            )
            if recommendation == "fix_before_upload":
                fixes = compatibility_report.get("recommended_fixes") or []
                next_step = fixes[0] if fixes else "Fix the highlighted relevance or extractability issues before submitting it."

            return f"{verdict}\n\n" + "\n".join(f"- {item}" for item in details) + f"\n\nNext step: {next_step}"

        row_count = file_profile.get("row_count", 0)
        column_count = file_profile.get("column_count", 0)
        if recommendation == "upload_now":
            verdict = "This structured CSV looks ready for the Databricks ETL pipeline."
        elif recommendation == "upload_with_warnings":
            verdict = "This CSV can be uploaded with caution, but the highlighted issues may weaken downstream analytics."
        elif recommendation == "fix_before_upload":
            verdict = "This CSV should be fixed before upload."
        else:
            verdict = "I reviewed the CSV and built a pipeline-readiness profile."

        next_step = (
            "I did not submit it because your message was a review question. "
            "If you want to submit it, say exactly: queue this for approval."
        )
        if recommendation == "fix_before_upload":
            fixes = compatibility_report.get("recommended_fixes") or []
            next_step = fixes[0] if fixes else "Fix the highlighted compatibility issues before submitting it."

        return (
            f"{verdict}\n\n"
            f"- Current attachment: \"{file_name}\".\n"
            f"- Rows: {row_count}; columns: {column_count}.\n"
            f"- Readiness: {score if score is not None else '-'} / 100.\n\n"
            f"Next step: {next_step}"
        )

    def _assess_pipeline_compatibility(self, file_profile):
        if not file_profile:
            return None

        if file_profile.get("profile_mode") == "document":
            file_size = int(file_profile.get("file_size_bytes") or 0)
            warnings = list(file_profile.get("warnings") or [])
            blocking_issues = []
            recommended_fixes = []
            domain_score = int(file_profile.get("document_domain_score") or 0)
            domain_status = file_profile.get("document_domain_status") or "unknown"
            off_domain_terms = file_profile.get("document_off_domain_terms") or []
            matched_terms = file_profile.get("document_domain_terms") or []
            score = 88

            if file_size <= 0:
                blocking_issues.append("The document is empty, so the IDP pipeline cannot extract any evidence from it.")
                score = 0

            if file_size and file_size < 80:
                warnings.append("The document is very small, so the extracted evidence may be too thin to be useful.")
                score -= 18

            if domain_status == "off_domain":
                blocking_issues.append(
                    "The document appears off-domain for Pulseon's healthcare IDP workflow. It looks more like a personal/professional document than facility evidence."
                )
                recommended_fixes.append(
                    "Upload a healthcare facility, NGO, hospital, clinic, service, capability, equipment, or Ghana health-source document instead."
                )
                score -= 65
            elif domain_status == "unknown":
                warnings.append(
                    "Pulsly could not find clear healthcare, facility, NGO, location, service, or capability signals in the readable text."
                )
                recommended_fixes.append(
                    "Use a source that explicitly names the facility or NGO and includes healthcare services, location, capabilities, equipment, procedures, or contact details."
                )
                score -= 42
            elif domain_status == "partial_match":
                warnings.append(
                    "The document has some healthcare-domain signals, but not enough strong facility evidence to treat it as high-confidence IDP input."
                )
                score -= 18
            elif domain_status == "unverified":
                warnings.append(
                    "Pulsly can only verify the file type locally. The actual healthcare-domain fit will depend on Databricks text extraction."
                )
                recommended_fixes.append(
                    "If possible, upload a text-first source or include a short text extract so Pulsly can validate healthcare relevance before approval."
                )
                score -= 28

            if off_domain_terms and domain_status != "off_domain":
                warnings.append(
                    f"The document also contains off-domain signals: {', '.join(off_domain_terms[:5])}."
                )
                score -= 10

            if file_profile.get("document_type") in {"PDF", "DOCX"}:
                score -= 8
                recommended_fixes.append(
                    "If possible, upload a text-rich version of this source, because scanned PDFs and image-heavy DOCX files weaken extraction quality."
                )

            score = max(0, min(100, int(round(score))))
            pipeline_can_ingest = not blocking_issues

            if blocking_issues or score < 55:
                recommended_action = "fix_before_upload"
                summary = "The Databricks IDP pipeline is available, but this source should not be approved as-is because document relevance or extractability is too weak."
            elif score < 80:
                recommended_action = "upload_with_warnings"
                summary = "The Databricks IDP pipeline can process this source, but approve with caution because document relevance or extraction quality is only partial."
            else:
                recommended_action = "upload_now"
                summary = "This source looks suitable for the Databricks IDP document pipeline because it has readable healthcare-domain evidence signals."

            return {
                "readiness_score": score,
                "pipeline_mode": PIPELINE_MODE_IDP_DOCUMENTS,
                "pipeline_path_label": "IDP document pipeline",
                "pipeline_can_ingest": pipeline_can_ingest,
                "recommended_action": recommended_action,
                "summary": summary,
                "blocking_issues": blocking_issues,
                "warnings": warnings,
                "recommended_fixes": list(dict.fromkeys(recommended_fixes)),
                "critical_field_status": [
                    {
                        "field": "healthcare_domain_fit",
                        "present": domain_status in {"partial_match", "strong_match"},
                        "missing_ratio": None,
                        "importance": "critical",
                        "description": (
                            f"Domain status: {domain_status}; score: {domain_score}/100; "
                            f"matched signals: {', '.join(matched_terms[:6]) or 'none'}."
                        ),
                    },
                    {
                        "field": "readable_text",
                        "present": bool(file_profile.get("text_preview")) or file_profile.get("document_type") in {"PDF", "DOCX"},
                        "missing_ratio": None,
                        "importance": "critical",
                        "description": "IDP needs extractable text before it can identify entities, claims, and evidence snippets.",
                    },
                ],
                "pipeline_cleaning_capabilities": self.DOCUMENT_PIPELINE_CAPABILITIES,
                "extra_columns": [],
            }

        metrics_by_key = {
            self._normalize_field_name(item["column"]): item
            for item in file_profile.get("column_metrics", [])
        }
        present_keys = set(file_profile.get("sanitized_columns") or [])

        blocking_issues = []
        warnings = []
        recommended_fixes = []
        critical_field_status = []
        score = 100

        def missing_ratio_for(key):
            metric = metrics_by_key.get(key)
            return float(metric.get("missing_ratio") or 0) if metric else None

        if file_profile.get("row_count", 0) == 0:
            blocking_issues.append("The file has no data rows, so the pipeline cannot build bronze or silver tables from it.")
            score = 0

        if file_profile.get("column_count", 0) == 0:
            blocking_issues.append("No usable header row was detected. The bronze ingest expects a CSV with column headers.")
            score = 0

        has_unique_id = "uniqueid" in present_keys
        has_name = "name" in present_keys
        has_source_url = "sourceurl" in present_keys
        has_region = "addressstateorregion" in present_keys
        has_city = "addresscity" in present_keys

        if not has_unique_id and not has_name and not has_source_url:
            blocking_issues.append(
                "The file is missing all stable identifier fields. Provide at least one of unique_id, name, or source_url so records do not collapse during deduplication."
            )
            recommended_fixes.append("Add a unique_id column, or at minimum a reliable name or source_url column for each record.")
            score -= 55

        name_missing_ratio = missing_ratio_for("name")
        source_missing_ratio = missing_ratio_for("sourceurl")
        region_missing_ratio = missing_ratio_for("addressstateorregion")
        city_missing_ratio = missing_ratio_for("addresscity")

        if has_name and name_missing_ratio is not None and name_missing_ratio >= 0.35:
            warnings.append(f"The name column is {int(name_missing_ratio * 100)}% empty, which weakens facility summaries and ID fallback quality.")
            recommended_fixes.append("Fill more facility names before upload, especially for rows that also lack source_url or unique_id.")
            score -= 18

        if has_region and region_missing_ratio is not None and region_missing_ratio >= 0.45:
            warnings.append(f"The address_stateOrRegion column is {int(region_missing_ratio * 100)}% empty, so region map and desert analytics will be incomplete.")
            recommended_fixes.append("Populate address_stateOrRegion for as many rows as possible if you want regional desert analysis to remain reliable.")
            score -= 22
        elif not has_region:
            warnings.append("address_stateOrRegion is missing entirely. The pipeline can ingest the file, but region-based maps and desert outputs will degrade.")
            recommended_fixes.append("Add address_stateOrRegion if the dataset should appear in regional map and underserved-region analysis.")
            score -= 18

        if has_city and city_missing_ratio is not None and city_missing_ratio >= 0.5:
            warnings.append(f"The address_city column is {int(city_missing_ratio * 100)}% empty, which reduces facility-level context in answers and retrieval.")
            score -= 8

        if has_source_url and source_missing_ratio is not None and source_missing_ratio >= 0.5 and not has_unique_id:
            warnings.append("source_url is mostly empty, so missing unique_id values will rely heavily on name-based ID fallback.")
            score -= 10

        if file_profile.get("duplicate_rows", 0):
            warnings.append("Duplicate rows were detected. Silver cleaning will deduplicate by unique_id, but duplicate records with weak identifiers may still collapse unpredictably.")
            recommended_fixes.append("Review duplicate rows before upload, especially if multiple rows describe the same facility.")
            score -= min(12, file_profile["duplicate_rows"])

        for key, metadata in self.CORE_PIPELINE_FIELDS.items():
            metric = metrics_by_key.get(key)
            critical_field_status.append(
                {
                    "field": metadata["label"],
                    "present": key in present_keys,
                    "missing_ratio": float(metric.get("missing_ratio") or 0) if metric else None,
                    "importance": metadata["importance"],
                    "description": metadata["description"],
                }
            )

        known_keys = set(self.CORE_PIPELINE_FIELDS.keys()) | {self._normalize_field_name(value) for value in self.ARRAY_FIELDS | self.INT_FIELDS | self.BOOL_FIELDS}
        extra_columns = [
            original
            for original, normalized in (file_profile.get("column_name_mapping") or {}).items()
            if normalized not in known_keys
        ]

        if extra_columns:
            warnings.append(
                f"{len(extra_columns)} columns are outside the main Pulseon pipeline contract. That is usually fine because bronze ingest preserves extra columns."
            )

        score = max(0, min(100, int(round(score))))

        pipeline_can_ingest = not any(
            text.startswith("The file has no data rows") or text.startswith("No usable header row")
            for text in blocking_issues
        )

        if blocking_issues or score < 55:
            recommended_action = "fix_before_upload"
            summary = "Databricks can read the file, but the current pipeline is likely to produce weak or unstable output unless you fix a few important fields first."
        elif score < 80:
            recommended_action = "upload_with_warnings"
            summary = "Databricks should process this file, but some downstream analytics will be partially degraded unless you clean the highlighted fields."
        else:
            recommended_action = "upload_now"
            summary = "This file looks compatible with the current Databricks pipeline. Minor cleanup may help quality, but upload should be safe."

        return {
            "readiness_score": score,
            "pipeline_mode": PIPELINE_MODE_STRUCTURED_CSV,
            "pipeline_path_label": "Structured CSV pipeline",
            "pipeline_can_ingest": pipeline_can_ingest,
            "recommended_action": recommended_action,
            "summary": summary,
            "blocking_issues": blocking_issues,
            "warnings": warnings,
            "recommended_fixes": list(dict.fromkeys(recommended_fixes)),
            "critical_field_status": critical_field_status,
            "pipeline_cleaning_capabilities": self.CLEANING_CAPABILITIES,
            "extra_columns": extra_columns[:12],
        }

    @staticmethod
    def _sanitize_history(history):
        sanitized = []
        for item in history or []:
            if not isinstance(item, dict):
                continue
            role = str(item.get("role") or "").strip().lower()
            content = str(item.get("content") or "").strip()
            if role not in {"user", "assistant"} or not content:
                continue
            sanitized.append({"role": role, "content": content[:1000]})
        return sanitized[-6:]

    @staticmethod
    def _coerce_confidence(value, default=0.35):
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            return default
        return max(0.0, min(1.0, numeric))

    @staticmethod
    def _tool_was_blocked(tool_trace, tool_name):
        return any(
            item.get("tool") == tool_name and int(item.get("count") or 0) == 0
            for item in tool_trace or []
            if isinstance(item, dict)
        )

    @classmethod
    def _workflow_route(cls, intent, file_profile):
        if file_profile and file_profile.get("pipeline_mode") == PIPELINE_MODE_IDP_DOCUMENTS:
            if intent in {"analyze_attached_file", "queue_upload_request", "direct_upload"}:
                return "idp_document_pipeline"
        if file_profile and file_profile.get("pipeline_mode") == PIPELINE_MODE_STRUCTURED_CSV:
            if intent in {"analyze_attached_file", "queue_upload_request", "direct_upload"}:
                return "structured_csv_pipeline"
        return cls.WORKFLOW_ROUTES.get(intent, "clarification")

    @classmethod
    def _workflow_evidence_requirement(cls, intent, file_profile):
        if file_profile and file_profile.get("pipeline_mode") == PIPELINE_MODE_IDP_DOCUMENTS:
            return "Document text must be extractable, claims must be linked to snippets, and verified evidence should be available before promotion to gold."
        if file_profile and file_profile.get("pipeline_mode") == PIPELINE_MODE_STRUCTURED_CSV:
            return "Structured rows need stable facility identifiers, names, location fields, and parsed free-form capability arrays for reliable downstream scoring."
        if intent in {"answer_dashboard_question", "answer_review_question"}:
            return "Use dashboard metrics, upload profile, compatibility report, and verified evidence summaries only."
        return "Ask for the missing file or decision context before taking action."

    @classmethod
    def _workflow_next_action(cls, intent, file_profile, compatibility_report, action_result):
        if action_result and action_result.get("type") == "queued_upload_request":
            return "Track the queued request on the Data Upload page until an admin approves it."
        if action_result and action_result.get("type") == "direct_upload":
            return "Monitor the Databricks job and sync the backend after the run completes."
        if action_result and action_result.get("type") == "approved":
            return "Databricks processing can begin for the approved upload."
        if action_result and action_result.get("type") == "rejected":
            return "Requester should fix the highlighted data issues and resubmit."
        if compatibility_report and compatibility_report.get("recommended_action") == "fix_before_upload":
            fixes = compatibility_report.get("recommended_fixes") or []
            return fixes[0] if fixes else "Fix the blocking compatibility issues before upload."
        if intent == "analyze_attached_file":
            return "Review the readiness recommendation, then queue or process the file if the user confirms."
        if file_profile:
            return "Use the file profile and compatibility report to decide whether to queue, process, or fix the upload."
        if intent == "clarify":
            return "Ask one direct follow-up question to unblock the workflow."
        return "Answer using available dashboard context and avoid unsupported clinical claims."

    @classmethod
    def _workflow_policy_gates(cls, intent, dashboard_context, file_profile, compatibility_report, tool_trace):
        gates = []
        upload_intent = intent in {"queue_upload_request", "direct_upload", "approve_request", "reject_request"}

        gates.append(
            {
                "name": "file_presence",
                "status": "passed" if file_profile else ("required" if upload_intent else "not_applicable"),
                "detail": "Attached source is available." if file_profile else "No file is attached to this request.",
            }
        )

        if compatibility_report:
            blocked = cls._tool_was_blocked(tool_trace, "compatibility_gate")
            gates.append(
                {
                    "name": "pipeline_compatibility",
                    "status": "blocked" if blocked else "passed",
                    "detail": compatibility_report.get("summary") or "Compatibility report was generated.",
                }
            )
        else:
            gates.append(
                {
                    "name": "pipeline_compatibility",
                    "status": "not_applicable",
                    "detail": "No file compatibility report was needed.",
                }
            )

        permissions = (dashboard_context or {}).get("permissions") or {}
        if intent == "queue_upload_request":
            gates.append(
                {
                    "name": "upload_permission",
                    "status": "passed" if permissions.get("can_request_upload") else "blocked",
                    "detail": "User can request upload review." if permissions.get("can_request_upload") else "User cannot request uploads.",
                }
            )
        elif intent == "direct_upload":
            gates.append(
                {
                    "name": "direct_upload_permission",
                    "status": "passed" if permissions.get("can_approve_upload") else "blocked",
                    "detail": "User can directly approve processing." if permissions.get("can_approve_upload") else "Direct upload requires approval permission.",
                }
            )

        if cls._tool_was_blocked(tool_trace, "action_confirmation_gate"):
            gates.append(
                {
                    "name": "action_confirmation",
                    "status": "blocked",
                    "detail": "Advice-style approval language was treated as guidance, not an action command.",
                }
            )

        return gates

    @classmethod
    def _build_workflow_trace(
        cls,
        plan,
        intent,
        dashboard_context,
        file_profile,
        compatibility_report,
        action_result,
        tool_trace,
        workflow_kind="dashboard",
    ):
        route = cls._workflow_route(intent, file_profile)
        return {
            "workflow_kind": workflow_kind,
            "route": route,
            "intent": intent,
            "confidence": cls._coerce_confidence((plan or {}).get("confidence")),
            "goal_summary": (plan or {}).get("goal_summary") or "",
            "llm_adapter": "openai_compatible_databricks_serving",
            "langchain_runtime": "databricks_notebooks",
            "genie_space_ready": bool(getattr(settings, "DATABRICKS_GENIE_SPACE_ID", "")),
            "evidence_required": cls._workflow_evidence_requirement(intent, file_profile),
            "policy_gates": cls._workflow_policy_gates(intent, dashboard_context, file_profile, compatibility_report, tool_trace),
            "next_action": cls._workflow_next_action(intent, file_profile, compatibility_report, action_result),
            "tools_used": [
                {
                    "tool": item.get("tool"),
                    "count": item.get("count"),
                    "warning": item.get("warning"),
                }
                for item in tool_trace or []
                if isinstance(item, dict)
            ],
        }

    def _plan(self, message, history, file_profile, dashboard_context, compatibility_report):
        available_actions = ["answer_dashboard_question", "clarify"]
        if file_profile and dashboard_context["permissions"]["can_request_upload"]:
            available_actions.append("queue_upload_request")
        if file_profile and dashboard_context["permissions"]["can_approve_upload"]:
            available_actions.append("direct_upload")
        if file_profile:
            available_actions.append("analyze_attached_file")

        planner_file_context = None
        if file_profile:
            planner_file_context = {
                "file_name": file_profile.get("file_name"),
                "profile_mode": file_profile.get("profile_mode"),
                "document_type": file_profile.get("document_type"),
                "document_domain_status": file_profile.get("document_domain_status"),
                "document_domain_score": file_profile.get("document_domain_score"),
                "document_validation_summary": file_profile.get("document_validation_summary"),
                "row_count": file_profile.get("row_count"),
                "column_count": file_profile.get("column_count"),
                "warnings": (file_profile.get("warnings") or [])[:4],
                "top_missing_columns": (file_profile.get("top_missing_columns") or [])[:4],
            }
        if compatibility_report:
            planner_file_context = {
                **(planner_file_context or {}),
                "compatibility": {
                    "readiness_score": compatibility_report.get("readiness_score"),
                    "pipeline_can_ingest": compatibility_report.get("pipeline_can_ingest"),
                    "recommended_action": compatibility_report.get("recommended_action"),
                    "blocking_issues": (compatibility_report.get("blocking_issues") or [])[:3],
                    "recommended_fixes": (compatibility_report.get("recommended_fixes") or [])[:3],
                },
            }

        compact_dashboard_context = {
            "total_hospitals": dashboard_context.get("total_hospitals"),
            "regions_at_risk": dashboard_context.get("regions_at_risk"),
            "critical_gaps": dashboard_context.get("critical_gaps"),
            "upload_status_counts": dashboard_context.get("upload_status_counts"),
            "permissions": dashboard_context.get("permissions"),
        }

        prompt = {
            "task": "Decide the next best assistant action for a dashboard copilot.",
            "rules": [
                "Choose exactly one intent from the allowed actions.",
                "Use the conversation history and current message to infer the user's intent naturally.",
                "Do not refuse a valid upload action when the user clearly wants the attached file submitted.",
                "Prefer analyze_attached_file when the user is asking about quality, completeness, readiness, errors, or whether the file looks good.",
                "Use the compatibility report to answer whether the current Databricks pipeline can handle the file as-is.",
                "Questions like 'is this okay for upload?', 'can I upload this?', 'should I upload?', or 'is this good to process?' are advisory and must use analyze_attached_file, not an upload action.",
                "Prefer queue_upload_request only when the user explicitly commands submission, such as 'queue this for approval', 'submit it for admin review', or directly confirms a prior queue prompt.",
                "Prefer direct_upload only when the user can approve uploads and explicitly commands processing, such as 'process this now', 'run the upload now', or directly confirms a prior process prompt.",
                "If recommended_action is fix_before_upload, do not choose queue_upload_request or direct_upload unless the user is explicitly overriding the warning and understands the risk.",
                "If there is no attached file and the user asks to upload something, choose clarify.",
                "Return JSON only.",
            ],
            "allowed_actions": available_actions,
            "current_message": message,
            "conversation_history": history,
            "file_attached": bool(file_profile),
            "file_context": planner_file_context,
            "compatibility_report": compatibility_report,
            "dashboard_context": compact_dashboard_context,
            "response_schema": {
                "intent": "one of allowed_actions",
                "confidence": "number between 0 and 1",
                "goal_summary": "short sentence describing the user's actual goal",
                "needs_file": "boolean",
                "should_reference_dashboard": "boolean",
                "should_reference_file": "boolean",
                "is_explicit_action_request": "boolean",
            },
        }

        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {
                    "role": "system",
                    "content": "You are Pulseon's dashboard operations planner. Return only strict JSON.",
                },
                {
                    "role": "user",
                    "content": json.dumps(prompt, ensure_ascii=False),
                },
            ],
            temperature=0,
            max_tokens=260,
        )

        plan = self._extract_json_object(response.choices[0].message.content)
        intent = str(plan.get("intent") or "").strip()
        if intent not in available_actions:
            raise ValueError(f"Planner returned unsupported intent: {intent}")
        return plan

    def _fallback_plan(self, message, file_profile, dashboard_context, compatibility_report):
        normalized = self._normalize_field_name(message)
        lowered = (message or "").lower()
        has_file = bool(file_profile)
        can_request_upload = dashboard_context["permissions"]["can_request_upload"]
        can_approve_upload = dashboard_context["permissions"]["can_approve_upload"]
        recommended_action = (compatibility_report or {}).get("recommended_action")

        review_cues = {
            "review",
            "quality",
            "clean",
            "cleaning",
            "csv",
            "file",
            "data",
            "ready",
            "readiness",
            "pipeline",
            "databricks",
            "handle",
            "fix",
            "change",
            "changes",
            "safe",
            "upload",
        }
        queue_cues = {"queue", "approval", "approve", "reviewers", "admin", "submit"}
        process_cues = {"process", "run", "start", "ingest", "uploadnow", "push"}
        dashboard_cues = {"dashboard", "alerts", "risk", "regions", "score", "gaps", "quality"}

        if has_file:
            if self._is_advisory_upload_message(message):
                return {
                    "intent": "analyze_attached_file",
                    "confidence": 0.6,
                    "goal_summary": "Advise whether the attached file is suitable for upload.",
                    "needs_file": True,
                    "should_reference_dashboard": False,
                    "should_reference_file": True,
                    "is_explicit_action_request": False,
                }
            if can_approve_upload and any(cue in normalized for cue in process_cues) and recommended_action != "fix_before_upload":
                return {
                    "intent": "direct_upload",
                    "confidence": 0.55,
                    "goal_summary": "Start processing the attached file now.",
                    "needs_file": True,
                    "should_reference_dashboard": False,
                    "should_reference_file": True,
                    "is_explicit_action_request": True,
                }
            if can_request_upload and any(cue in lowered for cue in queue_cues) and recommended_action != "fix_before_upload":
                return {
                    "intent": "queue_upload_request",
                    "confidence": 0.55,
                    "goal_summary": "Queue the attached file for admin approval.",
                    "needs_file": True,
                    "should_reference_dashboard": False,
                    "should_reference_file": True,
                    "is_explicit_action_request": True,
                }
            if any(cue in lowered for cue in review_cues):
                return {
                    "intent": "analyze_attached_file",
                    "confidence": 0.6,
                    "goal_summary": "Assess whether the attached file is ready for the Databricks pipeline.",
                    "needs_file": True,
                    "should_reference_dashboard": False,
                    "should_reference_file": True,
                    "is_explicit_action_request": False,
                }

        if any(cue in lowered for cue in dashboard_cues):
            return {
                "intent": "answer_dashboard_question",
                "confidence": 0.45,
                "goal_summary": "Answer a dashboard data quality question.",
                "needs_file": False,
                "should_reference_dashboard": True,
                "should_reference_file": False,
                "is_explicit_action_request": False,
            }

        return {
            "intent": "clarify",
            "confidence": 0.35,
            "goal_summary": "Clarify what the user wants next.",
            "needs_file": False,
            "should_reference_dashboard": bool(dashboard_context),
            "should_reference_file": has_file,
            "is_explicit_action_request": False,
        }

    def _execute_action(self, intent, file_obj):
        if intent == "queue_upload_request":
            job = create_pending_request(self.user, file_obj)
            return {
                "type": "queued_upload_request",
                "upload_id": str(job.id),
                "status": job.status,
                "file_name": job.original_name,
                "requires_approval": True,
                "message": "The file has been queued for admin approval.",
                "route": "/data-upload",
            }

        if intent == "direct_upload":
            job, task_id = create_direct_upload(self.user, file_obj)
            return {
                "type": "direct_upload",
                "upload_id": str(job.id),
                "status": job.status,
                "file_name": job.original_name,
                "requires_approval": False,
                "celery_task_id": task_id,
                "message": "The file was uploaded directly and processing has started.",
                "route": "/data-upload",
            }

        return {
            "type": "none",
            "message": None,
            "route": None,
        }

    def _should_use_genie_for_dashboard(self, message, file_profile, intent):
        if file_profile or intent != "answer_dashboard_question":
            return False
        if not self.genie or not self.genie.is_available():
            return False

        normalized = " ".join(re.sub(r"[^a-z0-9\s]", " ", (message or "").lower()).split())
        words = set(normalized.split())
        aggregate_phrases = {
            "how many",
            "medical desert",
            "medical deserts",
            "readiness score",
            "risk level",
            "which regions",
            "which facilities",
        }
        aggregate_words = {
            "alerts",
            "average",
            "avg",
            "best",
            "bottom",
            "compare",
            "count",
            "critical",
            "dashboard",
            "facilities",
            "flagged",
            "highest",
            "lowest",
            "rank",
            "regions",
            "score",
            "summary",
            "top",
            "total",
            "worst",
        }
        return any(phrase in normalized for phrase in aggregate_phrases) or bool(words & aggregate_words)

    def _genie_dashboard_context(self):
        return (
            "You are supporting Pulseon's Pulsly dashboard agent. Answer with governed Databricks Genie "
            "metrics over the workspace.pulseon healthcare tables. Prefer structured answers for "
            "dashboard totals, regional risk, readiness scores, facility counts, critical facilities, "
            "upload/quality summaries, and ranked lists. Use ethically careful language: readiness is a "
            "data/evidence readiness signal, not a direct clinical quality rating."
        )

    def _query_genie_for_dashboard(self, message, tool_trace):
        if self.genie_init_error:
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": 0,
                "warning": self.genie_init_error,
            })
            return None

        try:
            result = self.genie.ask(message, system_context=self._genie_dashboard_context())
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": result.get("row_count") or (1 if result.get("answer") else 0),
                "warning": result.get("warning") or None,
            })
            return result
        except Exception as exc:
            logger.exception("Dashboard Genie request failed.")
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": 0,
                "warning": str(exc),
            })
            return None

    @staticmethod
    def _compact_genie_result(result):
        if not result or not result.get("ok"):
            return None
        rows = (result.get("rows") or [])[:10]
        answer = str(result.get("answer") or "").strip()
        if rows or "workspace.pulseon" in answer.lower():
            answer = ""
        return {
            "answer": answer,
            "rows": rows,
            "row_count": result.get("row_count"),
            "status": result.get("status"),
            "warning": result.get("warning"),
        }

    def _compose_answer(self, message, history, dashboard_context, file_profile, compatibility_report, action_result, plan, genie_result=None):
        payload = {
            "task": "Write the assistant response for the Pulseon dashboard copilot.",
            "rules": [
                "Answer naturally and concisely.",
                "Use only the dashboard context, Databricks Genie result, file profile, compatibility report, action result, and recent conversation provided.",
                "If a Databricks Genie result is present, use it for aggregate dashboard metrics, counts, rankings, and comparisons.",
                "If an upload action succeeded, confirm what happened and what the user should expect next.",
                "When a file is attached, explicitly say whether the current Databricks pipeline can handle it as-is, and whether you recommend uploading now, uploading with caution, or fixing issues first.",
                "For unstructured documents, do not call the file good only because its extension is supported. Suitability requires readable text plus healthcare, facility, NGO, location, service, capability, equipment, procedure, or contact evidence.",
                "If a document appears off-domain, say it may be technically ingestible but should not be processed as Pulseon healthcare evidence.",
                "If no upload action was taken because explicit confirmation is required, say that clearly and give the exact command the user can send, such as 'queue this for approval'.",
                "Focus on pipeline-relevant risks before generic missing-value noise. Extra columns with missing values are not blockers by themselves.",
                "If the file quality looks weak, call out the most important pipeline risks and say what the user should change.",
                "Use ethically careful wording: readiness score is a data/evidence readiness signal, not a direct clinical quality rating.",
                "If the user asks for 'worst' or 'bad' hospitals, interpret that as lowest readiness or highest verification risk in the available dataset.",
                "If clarification is needed, ask one direct follow-up question.",
                "Do not mention hidden tools, JSON, or internal planning.",
            ],
            "current_message": message,
            "conversation_history": history,
            "dashboard_context": dashboard_context,
            "file_profile": file_profile,
            "compatibility_report": compatibility_report,
            "action_result": action_result,
            "plan": plan,
            "databricks_genie_result": self._compact_genie_result(genie_result),
        }

        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {
                    "role": "system",
                    "content": "You are Pulseon's dashboard AI copilot for data quality and upload operations.",
                },
                {
                    "role": "user",
                    "content": json.dumps(payload, ensure_ascii=False),
                },
            ],
            temperature=0.15,
            max_tokens=500,
        )

        return (response.choices[0].message.content or "").strip()

    @staticmethod
    def _is_advisory_review_message(message):
        lowered = (message or "").strip().lower()
        normalized = re.sub(r"\s+", " ", lowered)
        advisory_starters = (
            "should i ",
            "should we ",
            "would you ",
            "can i ",
            "can we ",
            "do you think ",
            "do you recommend ",
            "is it safe ",
            "is this safe ",
            "what do you think ",
            "what would you do ",
        )
        action_words = ("approve", "approved", "approval", "reject", "rejected", "rejection", "decline", "deny")
        return any(word in normalized for word in action_words) and (
            "?" in normalized or normalized.startswith(advisory_starters)
        )

    @staticmethod
    def _is_advisory_upload_message(message):
        lowered = (message or "").strip().lower()
        normalized = re.sub(r"\s+", " ", lowered)
        advisory_starters = (
            "can i ",
            "can we ",
            "could i ",
            "could we ",
            "do you recommend ",
            "do you think ",
            "is it ",
            "is this ",
            "should i ",
            "should we ",
            "so ",
            "would you ",
        )
        advisory_phrases = (
            "good for upload",
            "good to upload",
            "good for processing",
            "good to process",
            "okay for upload",
            "ok for upload",
            "okay to upload",
            "ok to upload",
            "safe for upload",
            "safe to upload",
            "ready for upload",
            "ready to upload",
            "suitable for upload",
            "suitable to process",
        )
        upload_words = ("upload", "process", "queue", "submit", "approval", "ingest")
        return (
            any(phrase in normalized for phrase in advisory_phrases)
            or (
                any(word in normalized for word in upload_words)
                and ("?" in normalized or normalized.startswith(advisory_starters))
            )
        )

    @staticmethod
    def _previous_message_invited_upload_action(history, intent):
        if not history:
            return False
        for item in reversed(history[-3:]):
            if item.get("role") != "assistant":
                continue
            content = str(item.get("content") or "").lower()
            if intent == "queue_upload_request":
                return any(phrase in content for phrase in ("queue", "submit", "admin approval", "upload queue"))
            if intent == "direct_upload":
                return any(phrase in content for phrase in ("process", "run", "start", "upload now"))
        return False

    @classmethod
    def _is_explicit_upload_action_request(cls, message, intent, history=None):
        if cls._is_advisory_upload_message(message):
            return False

        normalized = re.sub(r"[^a-z0-9\s]", " ", (message or "").lower())
        normalized = re.sub(r"\s+", " ", normalized).strip()
        if not normalized:
            return False

        confirmation_phrases = {
            "yes",
            "yes please",
            "yeah",
            "yep",
            "do it",
            "go ahead",
            "go ahead please",
            "proceed",
            "confirmed",
        }
        if normalized in confirmation_phrases:
            return cls._previous_message_invited_upload_action(history or [], intent)

        if intent == "queue_upload_request":
            explicit_phrases = (
                "queue it",
                "queue this",
                "queue the file",
                "submit it",
                "submit this",
                "submit the file",
                "send it for approval",
                "send this for approval",
                "send for admin review",
                "request approval",
                "add it to the upload queue",
                "add this to the upload queue",
                "queue for admin approval",
                "submit for admin approval",
            )
            return any(phrase in normalized for phrase in explicit_phrases)

        if intent == "direct_upload":
            explicit_phrases = (
                "process it",
                "process this",
                "process the file",
                "run it",
                "run this",
                "run the upload",
                "start processing",
                "start the job",
                "ingest it",
                "ingest this",
                "upload now",
                "upload it now",
                "process now",
                "run now",
            )
            return any(phrase in normalized for phrase in explicit_phrases)

        return False

    def _plan_upload_approval_review(self, message, history, review_payload, upload_context):
        prompt = {
            "task": "Decide the next best assistant action for an admin reviewing a queued upload request.",
            "rules": [
                "Choose exactly one intent from the allowed actions.",
                "Use the conversation history and current message to infer the user's intent naturally.",
                "Prefer answer_review_question when the admin is asking for guidance, explanation, readiness interpretation, or risk summary.",
                "Questions like 'should I approve this?', 'would you reject this?', or 'can this be approved?' are advisory questions, not action commands. They must stay in answer_review_question.",
                "Choose approve_request when the admin clearly wants the upload approved now.",
                "Choose reject_request when the admin clearly wants the upload rejected now.",
                "Only choose approve_request or reject_request when the admin is explicitly instructing you to act now, not when they are asking for advice.",
                "If the upload should be fixed before approval, do not approve unless the admin is clearly overriding that recommendation.",
                "If the admin message is vague or does not contain a clear goal, choose clarify.",
                "Return strict JSON only.",
            ],
            "allowed_actions": ["answer_review_question", "approve_request", "reject_request", "clarify"],
            "current_message": message,
            "conversation_history": history,
            "upload_context": upload_context,
            "review_payload": review_payload,
            "response_schema": {
                "intent": "one of allowed_actions",
                "confidence": "number between 0 and 1",
                "goal_summary": "short sentence describing the admin's intent",
                "approval_reason": "short sentence or empty string",
                "should_reference_review": "boolean",
                "is_explicit_action_request": "boolean",
            },
        }

        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {
                    "role": "system",
                    "content": "You are Pulseon's admin upload review planner. Return only strict JSON.",
                },
                {
                    "role": "user",
                    "content": json.dumps(prompt, ensure_ascii=False),
                },
            ],
            temperature=0,
            max_tokens=260,
        )

        plan = self._extract_json_object(response.choices[0].message.content)
        intent = str(plan.get("intent") or "").strip()
        if intent not in {"answer_review_question", "approve_request", "reject_request", "clarify"}:
            raise ValueError(f"Planner returned unsupported approval intent: {intent}")
        return plan

    def _fallback_upload_approval_plan(self, message, review_payload):
        normalized = self._normalize_field_name(message)
        recommended_action = ((review_payload or {}).get("pipeline_compatibility") or {}).get("recommended_action")

        if self._is_advisory_review_message(message):
            return {
                "intent": "answer_review_question",
                "confidence": 0.45,
                "goal_summary": "Advise the admin whether approving this upload is a good idea.",
                "approval_reason": "",
                "should_reference_review": True,
                "is_explicit_action_request": False,
            }

        if any(token in normalized for token in {"approve", "accept", "queueit", "processit", "letsapprove", "letsaccept"}):
            if recommended_action == "fix_before_upload":
                return {
                    "intent": "answer_review_question",
                    "confidence": 0.35,
                    "goal_summary": "Explain why this upload is risky to approve.",
                    "approval_reason": "",
                    "should_reference_review": True,
                    "is_explicit_action_request": False,
                }
            return {
                "intent": "approve_request",
                "confidence": 0.4,
                "goal_summary": "Approve the queued upload request.",
                "approval_reason": "",
                "should_reference_review": True,
                "is_explicit_action_request": True,
            }

        if any(token in normalized for token in {"reject", "decline", "deny", "sendback"}):
            return {
                "intent": "reject_request",
                "confidence": 0.4,
                "goal_summary": "Reject the queued upload request.",
                "approval_reason": "",
                "should_reference_review": True,
                "is_explicit_action_request": True,
            }

        return {
            "intent": "answer_review_question",
            "confidence": 0.35,
            "goal_summary": "Answer the admin's review question using the Pulsly file analysis.",
            "approval_reason": "",
            "should_reference_review": True,
            "is_explicit_action_request": False,
        }

    def _compose_upload_approval_answer(self, message, history, review_payload, upload_context, plan, action_result):
        payload = {
            "task": "Write the assistant response for an admin using Pulsly to review a queued upload request.",
            "rules": [
                "Answer naturally and concisely.",
                "Use only the upload context, review payload, recent conversation, plan, and action result provided.",
                "If the upload was approved or rejected, confirm what happened and why.",
                "If no action was taken, guide the admin clearly using the review payload.",
                "Reference the Databricks readiness recommendation when it matters.",
                "Use ethically careful wording: readiness score is a data/evidence readiness signal, not a direct clinical quality rating.",
                "Do not mention hidden tools, JSON, or internal planning.",
            ],
            "current_message": message,
            "conversation_history": history,
            "upload_context": upload_context,
            "review_payload": review_payload,
            "plan": plan,
            "action_result": action_result,
        }

        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {
                    "role": "system",
                    "content": "You are Pulseon's admin upload review copilot.",
                },
                {
                    "role": "user",
                    "content": json.dumps(payload, ensure_ascii=False),
                },
            ],
            temperature=0.15,
            max_tokens=420,
        )

        return (response.choices[0].message.content or "").strip()

    def handle_upload_approval_assistant(self, job, message, history=None, action_executor=None):
        sanitized_history = self._sanitize_history(history)
        review_payload = self.build_embedded_file_review(job.file) if job.file else None
        upload_context = {
            "request_id": str(job.id),
            "file_name": job.original_name,
            "status": job.status,
            "approval_status": job.approval_status,
            "submitted_at": job.created_at.isoformat(),
            "requested_by": getattr(job.requested_by, "username", None),
        }
        tool_trace = []

        if review_payload and review_payload.get("quality_report"):
            quality_report = review_payload["quality_report"]
            tool_trace.append(
                {
                    "tool": "file_profile",
                    "count": quality_report.get("row_count", 0) or 1,
                }
            )
        if review_payload and review_payload.get("pipeline_compatibility"):
            tool_trace.append({"tool": "pipeline_compatibility", "count": review_payload["pipeline_compatibility"].get("readiness_score", 0)})

        try:
            plan = self._plan_upload_approval_review(message, sanitized_history, review_payload, upload_context)
            tool_trace.append({"tool": "databricks_admin_review_planner", "count": 1})
        except Exception as exc:
            logger.exception("Upload approval planner failed.")
            plan = self._fallback_upload_approval_plan(message, review_payload)
            tool_trace.append({"tool": "databricks_admin_review_planner", "count": 0, "warning": str(exc)})

        intent = plan.get("intent") or "clarify"
        action_result = {"type": "none", "message": None, "route": None, "status": job.approval_status or job.status}
        explicit_action = bool(plan.get("is_explicit_action_request"))

        compatibility = (review_payload or {}).get("pipeline_compatibility") or {}
        if intent in {"approve_request", "reject_request"} and (self._is_advisory_review_message(message) or not explicit_action):
            intent = "answer_review_question"
            tool_trace.append({
                "tool": "action_confirmation_gate",
                "count": 0,
                "warning": "Advice-style approval language was treated as guidance only. A direct action command is required to approve or reject.",
            })
        elif intent == "approve_request" and compatibility.get("recommended_action") == "fix_before_upload":
            intent = "answer_review_question"
            tool_trace.append({
                "tool": "compatibility_gate",
                "count": 0,
                "warning": "Approval action was withheld because the file should be fixed before approval.",
            })
        elif intent in {"approve_request", "reject_request"} and action_executor:
            action_result = action_executor(intent, plan)
            tool_trace.append({"tool": action_result["type"], "count": 1})

        plan = {
            **plan,
            "intent": intent,
            "is_explicit_action_request": explicit_action,
        }

        try:
            answer = self._compose_upload_approval_answer(message, sanitized_history, review_payload, upload_context, plan, action_result)
            tool_trace.append({"tool": "databricks_admin_review_response", "count": 1})
        except Exception as exc:
            logger.exception("Upload approval response generation failed.")
            tool_trace.append({"tool": "databricks_admin_review_response", "count": 0, "warning": str(exc)})
            if action_result["type"] == "approved":
                answer = f"I approved {job.original_name}. It has been queued for Databricks processing."
            elif action_result["type"] == "rejected":
                answer = f"I rejected {job.original_name}. The requester should fix the highlighted issues before resubmitting."
            elif review_payload:
                answer = review_payload.get("answer") or "I reviewed the file and summarized the most important approval signals above."
            else:
                answer = "I can help review this queued upload and approve or reject it in natural language."

        workflow_trace = self._build_workflow_trace(
            plan=plan,
            intent=intent,
            dashboard_context={"permissions": {"can_request_upload": True, "can_approve_upload": True}},
            file_profile=(review_payload or {}).get("quality_report"),
            compatibility_report=(review_payload or {}).get("pipeline_compatibility"),
            action_result=action_result,
            tool_trace=tool_trace,
            workflow_kind="admin_upload_review",
        )

        return {
            "answer": answer,
            "intent": intent,
            "action": action_result,
            "pulsly_review": review_payload,
            "tool_trace": tool_trace,
            "workflow": workflow_trace,
            "model": self.model,
        }

    def handle(self, message, history=None, file_obj=None):
        sanitized_history = self._sanitize_history(history)
        dashboard_context = self._build_dashboard_context()
        file_profile = self._profile_uploaded_file(file_obj) if file_obj else None
        compatibility_report = self._assess_pipeline_compatibility(file_profile) if file_profile else None
        tool_trace = []

        if file_profile:
            tool_trace.append({"tool": "file_profile", "count": file_profile.get("row_count", 0) or 1})
        if compatibility_report:
            tool_trace.append({"tool": "pipeline_compatibility", "count": compatibility_report.get("readiness_score", 0)})

        try:
            plan = self._plan(message, sanitized_history, file_profile, dashboard_context, compatibility_report)
            tool_trace.append({"tool": "databricks_agent_planner", "count": 1})
        except Exception as exc:
            logger.exception("Dashboard agent planner failed.")
            plan = self._fallback_plan(message, file_profile, dashboard_context, compatibility_report)
            tool_trace.append({"tool": "databricks_agent_planner", "count": 0, "warning": str(exc)})

        intent = plan.get("intent") or "clarify"
        action_result = {"type": "none", "message": None, "route": None}
        genie_result = None

        if intent in {"queue_upload_request", "direct_upload"}:
            explicit_action = self._is_explicit_upload_action_request(
                message,
                intent,
                sanitized_history,
            )
            if not explicit_action:
                tool_trace.append({
                    "tool": "action_confirmation_gate",
                    "count": 0,
                    "warning": "Advisory upload language was treated as guidance only. A direct command is required to queue or process a file.",
                })
                intent = "analyze_attached_file"
                plan = {
                    **plan,
                    "intent": intent,
                    "goal_summary": "Advise whether the attached file is suitable; no upload action was taken because explicit confirmation is required.",
                    "is_explicit_action_request": False,
                }
            elif compatibility_report and compatibility_report.get("recommended_action") == "fix_before_upload":
                tool_trace.append({
                    "tool": "compatibility_gate",
                    "count": 0,
                    "warning": "Upload action was withheld because the file should be fixed before upload.",
                })
                intent = "analyze_attached_file"
                plan = {
                    **plan,
                    "intent": intent,
                    "goal_summary": "Advise whether the attached file is suitable; no upload action was taken because the compatibility gate blocked it.",
                    "is_explicit_action_request": False,
                }
            elif not file_obj:
                intent = "clarify"
                plan = {
                    **plan,
                    "intent": intent,
                    "goal_summary": "Ask for the file needed before taking an upload action.",
                    "is_explicit_action_request": False,
                }
            else:
                action_result = self._execute_action(intent, file_obj)
                tool_trace.append({"tool": action_result["type"], "count": 1})

        if self._should_use_genie_for_dashboard(message, file_profile, intent):
            genie_result = self._query_genie_for_dashboard(message, tool_trace)

        if file_profile and (intent == "analyze_attached_file" or action_result.get("type") in {"queued_upload_request", "direct_upload"}):
            answer = self._compose_deterministic_file_review_answer(file_profile, compatibility_report, action_result)
            tool_trace.append({"tool": "deterministic_file_review_response", "count": 1})
        else:
            try:
                answer = self._compose_answer(
                    message,
                    sanitized_history,
                    dashboard_context,
                    file_profile,
                    compatibility_report,
                    action_result,
                    plan,
                    genie_result=genie_result,
                )
                tool_trace.append({"tool": "databricks_agent_response", "count": 1})
            except Exception as exc:
                logger.exception("Dashboard agent response generation failed.")
                tool_trace.append({"tool": "databricks_agent_response", "count": 0, "warning": str(exc)})

                if action_result["type"] == "queued_upload_request":
                    answer = (
                        f"I've queued {action_result['file_name']} for admin approval. "
                        "You can track it in the Data Upload page."
                    )
                elif action_result["type"] == "direct_upload":
                    answer = (
                        f"I uploaded {action_result['file_name']} directly and processing has started. "
                        "You can track the run from the Data Upload page."
                    )
                elif file_profile:
                    if file_profile.get("profile_mode") == "document":
                        summary = compatibility_report["summary"] if compatibility_report else (
                            f"I reviewed {file_profile['file_name']}. It is a {file_profile.get('document_type') or 'document'} source that can be routed through the IDP pipeline."
                        )
                    else:
                        summary = compatibility_report["summary"] if compatibility_report else (
                            f"I reviewed {file_profile['file_name']}. It has {file_profile['row_count']} rows and {file_profile['column_count']} columns."
                        )
                    if compatibility_report and compatibility_report.get("recommended_fixes"):
                        answer = f"{summary} First fix: {compatibility_report['recommended_fixes'][0]}"
                    else:
                        answer = summary
                elif genie_result and genie_result.get("rows"):
                    answer = f"Databricks Genie returned {genie_result.get('row_count') or len(genie_result['rows'])} structured result rows for this dashboard question."
                elif genie_result and genie_result.get("answer") and "workspace.pulseon" not in str(genie_result.get("answer")).lower():
                    answer = genie_result["answer"]
                else:
                    answer = (
                        "I can help you review dashboard data quality or submit an attached file for the upload queue. "
                        "Attach a file if you want me to inspect or submit it."
                    )

        workflow_trace = self._build_workflow_trace(
            plan=plan,
            intent=intent,
            dashboard_context=dashboard_context,
            file_profile=file_profile,
            compatibility_report=compatibility_report,
            action_result=action_result,
            tool_trace=tool_trace,
            workflow_kind="dashboard_copilot",
        )

        return {
            "answer": answer,
            "intent": intent,
            "action": action_result,
            "quality_report": file_profile,
            "pipeline_compatibility": compatibility_report,
            "tool_trace": tool_trace,
            "workflow": workflow_trace,
            "model": self.model,
        }
