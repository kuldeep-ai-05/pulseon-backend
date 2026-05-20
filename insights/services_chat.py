import json
import logging
import os
import re

from django.conf import settings
from openai import OpenAI

from facilities.models import Facility
from .services_databricks import DatabricksSQLService
from .services_genie import DatabricksGenieService
from .services_rag import DatabricksVectorSearchRAG

logger = logging.getLogger(__name__)


class PulseonChatService:
    GREETING_QUERIES = {
        "hi",
        "hello",
        "hey",
        "good morning",
        "good afternoon",
        "good evening",
        "yo",
    }
    GRATITUDE_QUERIES = {
        "thanks",
        "thank you",
        "thankyou",
        "thx",
    }
    CAPABILITY_QUERIES = {
        "help",
        "what can you do",
        "what do you do",
        "how can you help",
        "who are you",
    }
    SMALL_TALK_QUERIES = {
        "how are you",
        "how are you doing",
        "sup",
        "what's up",
        "whats up",
        "okay",
        "ok",
        "cool",
    }
    DOMAIN_KEYWORDS = {
        "region",
        "desert",
        "facility",
        "facilities",
        "hospital",
        "clinic",
        "readiness",
        "risk",
        "score",
        "medical",
        "diagnostic",
        "lab",
        "laboratory",
        "ultrasound",
        "ghana",
        "accra",
        "tamale",
        "kumasi",
        "volta",
        "northern",
        "map",
        "underserved",
        "gap",
        "flag",
        "flagged",
        "flags",
        "upload",
    }
    TABLE_KEYWORDS = {"table", "tabular", "list", "rank", "ranked", "top", "bottom"}
    CHART_KEYWORDS = {"chart", "graph", "plot", "visual", "visualize", "bar"}

    def __init__(self):
        self.sql = DatabricksSQLService.from_settings()
        self.rag = None
        self.genie = None
        self.rag_init_error = None
        self.genie_init_error = None

        try:
            self.rag = DatabricksVectorSearchRAG()
        except Exception as exc:
            self.rag_init_error = str(exc)

        try:
            self.genie = DatabricksGenieService.from_settings()
        except Exception as exc:
            self.genie_init_error = str(exc)

        self.client = OpenAI(
            api_key=settings.DATABRICKS_TOKEN,
            base_url=f"{settings.DATABRICKS_HOST}/serving-endpoints",
            timeout=12.0,
            max_retries=0,
        )
        self.model = settings.DATABRICKS_SERVING_MODEL
        self.catalog = settings.DATABRICKS_UC_CATALOG or "workspace"
        self.schema = settings.DATABRICKS_UC_SCHEMA or "pulseon"

    @staticmethod
    def _normalize_query(query: str) -> str:
        return " ".join(re.sub(r"[^a-z0-9\s]", " ", (query or "").lower()).split())

    def _maybe_handle_small_talk(self, query: str):
        normalized = self._normalize_query(query)
        words = normalized.split()

        if normalized in self.GREETING_QUERIES:
            return {
                "answer": (
                    "Hello. I can help you explore Pulseon's Ghana healthcare dataset.\n\n"
                    "Try asking things like:\n"
                    "- Which regions are currently medical deserts?\n"
                    "- Show me facilities in Tamale with low readiness scores.\n"
                    "- Tell me more about Universal Health Clinic.\n"
                    "- Which regions have no deserts right now?"
                ),
                "citations": [],
                "tool_trace": [{"tool": "intent_router", "count": 0}],
                "rag_count": 0,
                "structured_count": 0,
                "model": "rule-based",
            }

        if normalized in self.GRATITUDE_QUERIES:
            return {
                "answer": (
                    "You're welcome. If you'd like, I can help with regional desert analysis, "
                    "facility comparisons, readiness scores, or facility-level summaries."
                ),
                "citations": [],
                "tool_trace": [{"tool": "intent_router", "count": 0}],
                "rag_count": 0,
                "structured_count": 0,
                "model": "rule-based",
            }

        if normalized in self.CAPABILITY_QUERIES:
            return {
                "answer": (
                    "I can help you inspect Pulseon's healthcare intelligence data for Ghana.\n\n"
                    "I’m best at:\n"
                    "- identifying underserved or medical-desert regions\n"
                    "- comparing facility readiness and risk\n"
                    "- summarizing a specific clinic or hospital\n"
                    "- grounding answers in cited facility records\n\n"
                    "Ask me a region or facility question and I’ll use the live dataset."
                ),
                "citations": [],
                "tool_trace": [{"tool": "intent_router", "count": 0}],
                "rag_count": 0,
                "structured_count": 0,
                "model": "rule-based",
            }

        if normalized in self.SMALL_TALK_QUERIES:
            return {
                "answer": (
                    "I’m ready to help. Try a question about a Ghana region, a facility, "
                    "readiness scores, or medical deserts."
                ),
                "citations": [],
                "tool_trace": [{"tool": "intent_router", "count": 0}],
                "rag_count": 0,
                "structured_count": 0,
                "model": "rule-based",
            }

        if len(words) <= 2 and not any(word in self.DOMAIN_KEYWORDS for word in words):
            return {
                "answer": (
                    "Could you make that a little more specific? I can help with facility lookups, "
                    "regional desert analysis, readiness trends, and grounded healthcare summaries."
                ),
                "citations": [],
                "tool_trace": [{"tool": "intent_router", "count": 0}],
                "rag_count": 0,
                "structured_count": 0,
                "model": "rule-based",
            }

        return None

    def _tool_region_summary(self, query: str):
        sql = f"""
        SELECT
            region,
            facility_count,
            avg_score,
            critical_count,
            is_medical_desert,
            centroid_lat,
            centroid_lng
        FROM {self.catalog}.{self.schema}.gold_deserts
        ORDER BY avg_score ASC
        LIMIT 20
        """
        return self.sql.fetch_all(sql)

    def _tool_top_facilities(self, query: str):
        normalized = self._normalize_query(query)
        wants_low = any(keyword in normalized for keyword in ["low", "lowest", "bottom", "worst", "critical", "flagged"])
        order_direction = "ASC" if wants_low else "DESC"
        sql = f"""
        SELECT
            unique_id,
            name,
            address_city,
            address_stateOrRegion,
            facilityTypeId,
            readiness_score,
            risk_level,
            suspicious_capability_flag,
            latitude,
            longitude
        FROM {self.catalog}.{self.schema}.gold_facilities
        ORDER BY readiness_score {order_direction}
        LIMIT 20
        """
        return self.sql.fetch_all(sql)

    @staticmethod
    def _has_any_phrase(normalized_query: str, phrases: set[str]):
        return any(phrase in normalized_query for phrase in phrases)

    def _should_use_genie(self, normalized_query: str):
        if not self.genie or not self.genie.is_available():
            return False

        # Insight Bricks should be hybrid by default:
        # RAG supplies citation/evidence snippets, while Genie supplies governed
        # aggregate SQL context. Evidence-first wording should not suppress Genie.
        words = set(normalized_query.split())
        if not normalized_query:
            return False

        if len(words) <= 2 and not any(word in self.DOMAIN_KEYWORDS for word in words):
            return False

        if any(word in self.DOMAIN_KEYWORDS for word in words):
            return True

        aggregate_phrases = {
            "how many",
            "medical desert",
            "medical deserts",
            "readiness score",
            "risk level",
            "flagged hospitals",
            "flagged facilities",
            "supporting evidence",
            "which regions",
            "which facilities",
        }
        aggregate_words = {
            "average",
            "avg",
            "best",
            "bottom",
            "compare",
            "count",
            "counts",
            "critical",
            "capability",
            "capabilities",
            "evidence",
            "flag",
            "flagged",
            "flags",
            "highest",
            "least",
            "list",
            "lowest",
            "rank",
            "ranked",
            "ranking",
            "stats",
            "summary",
            "table",
            "top",
            "total",
            "worst",
        }
        return self._has_any_phrase(normalized_query, aggregate_phrases) or bool(words & aggregate_words)

    def _genie_system_context(self):
        return (
            "You are answering over Pulseon's Databricks Genie space for Ghana healthcare planning. "
            "Use governed workspace.pulseon tables exposed to the space. Prefer structured aggregate "
            "answers for counts, rankings, comparisons, readiness scores, regional summaries, and medical "
            "desert questions. Keep output concise and include the relevant facility or region names."
        )

    def _run_genie(self, query: str, tool_trace: list[dict]):
        if self.genie_init_error:
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": 0,
                "warning": self.genie_init_error,
            })
            return None

        try:
            result = self.genie.ask(query, system_context=self._genie_system_context())
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": result.get("row_count") or (1 if result.get("answer") else 0),
                "warning": result.get("warning") or None,
            })
            return result
        except Exception as exc:
            logger.exception("Databricks Genie request failed.")
            tool_trace.append({
                "tool": "genie_text2sql",
                "count": 0,
                "warning": str(exc),
            })
            return None

    def _fallback_structured_tool(self, query: str, normalized_query: str, tool_trace: list[dict]):
        if any(word in normalized_query for word in ["desert", "gap", "underserved", "region", "map"]):
            structured = self._tool_region_summary(query)
            tool_trace.append({
                "tool": "region_summary_sql",
                "count": len(structured),
            })
            return structured, "region_summary_sql"

        structured = self._tool_top_facilities(query)
        tool_trace.append({
            "tool": "facility_summary_sql",
            "count": len(structured),
        })
        return structured, "facility_summary_sql"

    @staticmethod
    def _claim_sort_key(claim: dict):
        return (
            0 if claim.get("usable_in_gold") else 1,
            -(float(claim.get("verification_score") or 0)),
            claim.get("field_name") or "",
            claim.get("field_value") or "",
        )

    @classmethod
    def _claim_preview(cls, evidence_payload: dict, limit: int = 2):
        claims = evidence_payload.get("verified_claims") if isinstance(evidence_payload, dict) else []
        if not isinstance(claims, list):
            return []

        previews = []
        for claim in sorted(
            (claim for claim in claims if isinstance(claim, dict)),
            key=cls._claim_sort_key,
        )[:limit]:
            evidence_snippet = claim.get("evidence_snippet") or ""
            verification_notes = claim.get("verification_notes") or ""
            previews.append(
                {
                    "field_name": claim.get("field_name"),
                    "field_value": claim.get("field_value"),
                    "verification_status": claim.get("verification_status"),
                    "verification_score": claim.get("verification_score"),
                    "verification_notes": verification_notes[:700],
                    "evidence_snippet": evidence_snippet[:700],
                    "source_path": cls._safe_source_label(claim.get("source_path")),
                    "page_number": claim.get("page_number"),
                    "document_id": claim.get("document_id"),
                }
            )
        return previews

    def _load_local_evidence(self, unique_ids: list[str]):
        cleaned_ids = [str(unique_id).strip() for unique_id in unique_ids if unique_id]
        if not cleaned_ids:
            return {}

        rows = Facility.objects.filter(unique_id__in=cleaned_ids).values(
            "unique_id",
            "verification_summary",
            "verified_claims",
        )
        return {
            row["unique_id"]: {
                "verification_summary": row.get("verification_summary") or {},
                "verified_claims": row.get("verified_claims") or [],
            }
            for row in rows
        }

    @staticmethod
    def _safe_float(value):
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _safe_source_label(value):
        text = str(value or "").strip()
        if not text:
            return ""
        if text.startswith(("dbfs:/", "/Volumes/", "s3://")):
            return os.path.basename(text.rstrip("/")) or "source document"
        return text

    @classmethod
    def _coerce_llm_text(cls, value):
        if value is None:
            return ""
        if isinstance(value, str):
            return value
        if isinstance(value, list):
            return "".join(cls._coerce_llm_text(item) for item in value)
        if isinstance(value, dict):
            for key in ("text", "content", "output_text"):
                if key in value:
                    return cls._coerce_llm_text(value.get(key))
            return ""
        return str(value)

    @classmethod
    def _sanitize_public_answer(cls, value):
        text = cls._coerce_llm_text(value)
        text = re.sub(
            r"(?:dbfs:/|/Volumes/|s3://)[^\s,)]+/([^/\s,)]+)",
            lambda match: cls._safe_source_label(match.group(0)),
            text,
        )
        return text.replace("structured_tool_output.json", "structured evidence table")

    @staticmethod
    def _dedupe_by_unique_id(items: list[dict]) -> list[dict]:
        seen = set()
        deduped = []
        for item in items:
            key = item.get("unique_id") or item.get("name") or id(item)
            if key in seen:
                continue
            seen.add(key)
            deduped.append(item)
        return deduped

    @staticmethod
    def _is_ranking_query(normalized_query: str) -> bool:
        ranking_terms = {
            "best",
            "top",
            "highest",
            "rank",
            "ranked",
            "among",
            "overall",
            "all",
            "worst",
            "lowest",
            "bottom",
        }
        return any(term in normalized_query.split() for term in ranking_terms)

    @staticmethod
    def _has_negative_ranking_language(normalized_query: str) -> bool:
        return any(term in normalized_query.split() for term in ["worst", "bad", "poor", "lowest", "bottom"])

    def _infer_visual_preferences(self, query: str, structured: list[dict], is_region_query: bool):
        if not structured:
            return False, False

        normalized = self._normalize_query(query)
        wants_table = any(keyword in normalized for keyword in self.TABLE_KEYWORDS)
        wants_chart = any(keyword in normalized for keyword in self.CHART_KEYWORDS)

        if wants_table or wants_chart:
            return wants_table, wants_chart

        comparison_keywords = {"compare", "comparison", "trend", "summary", "show", "which", "most", "least", "lowest", "highest", "best", "top", "rank", "ranked", "among", "overall"}
        if is_region_query or any(keyword in normalized.split() for keyword in comparison_keywords):
            return True, True

        return False, False

    def _build_region_render_payload(self, query: str, structured: list[dict]):
        wants_table, wants_chart = self._infer_visual_preferences(query, structured, is_region_query=True)
        if not wants_table and not wants_chart:
            return {}

        normalized = self._normalize_query(query)
        rows = list(structured)
        if "no desert" in normalized or "no deserts" in normalized:
            rows = [row for row in rows if not row.get("is_medical_desert")]
            rows = sorted(
                rows,
                key=lambda row: (
                    -(self._safe_float(row.get("avg_score")) or -1),
                    row.get("region") or "",
                ),
            )
            title = "Regions not flagged as medical deserts"
            subtitle = "Ranked by higher average score first."
            chart_title = "Average score by non-desert region"
            chart_metric = "avg_score"
            chart_metric_label = "Average score"
        else:
            rows = sorted(
                rows,
                key=lambda row: (
                    self._safe_float(row.get("avg_score")) or 999999,
                    -(int(row.get("critical_count") or 0)),
                    row.get("region") or "",
                ),
            )
            title = "Regional underserved summary"
            subtitle = "Lowest average score regions appear first."
            chart_title = "Lowest average scores by region"
            chart_metric = "avg_score"
            chart_metric_label = "Average score"

        trimmed = rows[:8]
        payload: dict = {
            "response_mode": "table_chart" if wants_table and wants_chart else "table" if wants_table else "chart",
            "title": title,
            "subtitle": subtitle,
        }

        if wants_table:
            payload["table"] = {
                "title": title,
                "columns": [
                    {"key": "region", "label": "Region"},
                    {"key": "facility_count", "label": "Facilities"},
                    {"key": "avg_score", "label": "Avg Score", "format": "number"},
                    {"key": "critical_count", "label": "Critical", "format": "integer"},
                    {"key": "is_medical_desert", "label": "Desert Flag", "format": "boolean"},
                ],
                "rows": [
                    {
                        "region": row.get("region"),
                        "facility_count": row.get("facility_count"),
                        "avg_score": self._safe_float(row.get("avg_score")),
                        "critical_count": row.get("critical_count"),
                        "is_medical_desert": bool(row.get("is_medical_desert")),
                    }
                    for row in trimmed
                ],
            }

        if wants_chart:
            payload["chart"] = {
                "type": "bar",
                "title": chart_title,
                "metric_label": chart_metric_label,
                "labels": [row.get("region") or "Unknown" for row in trimmed],
                "values": [self._safe_float(row.get(chart_metric)) or 0 for row in trimmed],
            }

        return payload

    def _build_facility_render_payload(self, query: str, structured: list[dict]):
        wants_table, wants_chart = self._infer_visual_preferences(query, structured, is_region_query=False)
        if not wants_table and not wants_chart:
            return {}

        normalized = self._normalize_query(query)
        wants_low = any(keyword in normalized for keyword in ["low", "lowest", "bottom", "worst"])
        sorted_rows = sorted(
            structured,
            key=lambda row: self._safe_float(row.get("readiness_score")) or (999999 if wants_low else -1),
            reverse=not wants_low,
        )
        trimmed = sorted_rows[:8]

        title = "Facility readiness comparison" if len(trimmed) > 1 else "Facility summary"
        subtitle = "Derived from the latest structured facility summary."

        payload: dict = {
            "response_mode": "table_chart" if wants_table and wants_chart else "table" if wants_table else "chart",
            "title": title,
            "subtitle": subtitle,
        }

        if wants_table:
            payload["table"] = {
                "title": title,
                "columns": [
                    {"key": "name", "label": "Facility"},
                    {"key": "address_city", "label": "City"},
                    {"key": "address_stateOrRegion", "label": "Region"},
                    {"key": "readiness_score", "label": "Readiness", "format": "number"},
                    {"key": "risk_level", "label": "Risk"},
                ],
                "rows": [
                    {
                        "name": row.get("name"),
                        "address_city": row.get("address_city"),
                        "address_stateOrRegion": row.get("address_stateOrRegion"),
                        "readiness_score": self._safe_float(row.get("readiness_score")),
                        "risk_level": row.get("risk_level"),
                    }
                    for row in trimmed
                ],
            }

        if wants_chart:
            payload["chart"] = {
                "type": "bar",
                "title": "Facility readiness scores",
                "metric_label": "Readiness score",
                "labels": [row.get("name") or "Unknown" for row in trimmed],
                "values": [self._safe_float(row.get("readiness_score")) or 0 for row in trimmed],
            }

        return payload

    @staticmethod
    def _has_region_shape(rows: list[dict]):
        if not rows:
            return False
        keys = set(rows[0].keys())
        return {"region", "avg_score"}.issubset(keys) or {"region", "facility_count"}.issubset(keys)

    @staticmethod
    def _has_facility_shape(rows: list[dict]):
        if not rows:
            return False
        keys = set(rows[0].keys())
        return {"name", "readiness_score"}.issubset(keys)

    def _build_generic_table_payload(self, query: str, structured: list[dict]):
        if not structured:
            return {}

        normalized = self._normalize_query(query)
        if not any(keyword in normalized for keyword in self.TABLE_KEYWORDS | {"show", "which", "compare", "summary"}):
            return {}

        first_row = structured[0] if isinstance(structured[0], dict) else {}
        keys = [key for key in first_row.keys() if not str(key).startswith("_")][:7]
        if not keys:
            return {}

        return {
            "response_mode": "table",
            "title": "Genie structured result",
            "subtitle": "Generated from the Databricks Genie space.",
            "table": {
                "title": "Genie structured result",
                "columns": [{"key": key, "label": str(key).replace("_", " ").title()} for key in keys],
                "rows": [
                    {
                        key: row.get(key)
                        for key in keys
                    }
                    for row in structured[:8]
                    if isinstance(row, dict)
                ],
            },
        }

    def _route_tools(self, query: str):
        normalized_query = self._normalize_query(query)
        tool_trace = []

        if self.rag is None:
            rag_hits = []
            tool_trace.append({
                "tool": "rag_retrieve",
                "count": 0,
                "warning": self.rag_init_error or "Vector Search retriever is unavailable.",
            })
        else:
            try:
                rag_hits = self.rag.retrieve(query, top_k=settings.DATABRICKS_RAG_RESULT_COUNT)
                tool_trace.append({
                    "tool": "rag_retrieve",
                    "count": len(rag_hits),
                })
            except Exception as exc:
                rag_hits = []
                tool_trace.append({
                    "tool": "rag_retrieve",
                    "count": 0,
                    "warning": str(exc),
                })

        genie_result = None
        structured_source = ""
        structured = []

        if self._should_use_genie(normalized_query):
            genie_result = self._run_genie(query, tool_trace)
            if genie_result and genie_result.get("rows"):
                structured = genie_result["rows"]
                structured_source = "genie_text2sql"

        if not structured:
            structured, structured_source = self._fallback_structured_tool(query, normalized_query, tool_trace)

        return rag_hits, structured, tool_trace, genie_result, structured_source

    def _build_answer_context(self, query: str):
        rag_hits, structured, tool_trace, genie_result, structured_source = self._route_tools(query)
        rag_hits = self._dedupe_by_unique_id(rag_hits)
        evidence_lookup = self._load_local_evidence([item.get("unique_id") for item in rag_hits])
        if evidence_lookup:
            tool_trace.append({
                "tool": "local_evidence_lookup",
                "count": len(evidence_lookup),
            })
        normalized_query = self._normalize_query(query)
        is_region_query = any(word in normalized_query for word in ["desert", "gap", "underserved", "region", "map"])
        is_ranking_query = self._is_ranking_query(normalized_query)
        has_negative_ranking_language = self._has_negative_ranking_language(normalized_query)
        if structured_source == "genie_text2sql" and structured:
            if self._has_region_shape(structured):
                render_payload = self._build_region_render_payload(query, structured)
            elif self._has_facility_shape(structured):
                render_payload = self._build_facility_render_payload(query, structured)
            else:
                render_payload = self._build_generic_table_payload(query, structured)
        else:
            render_payload = (
                self._build_region_render_payload(query, structured)
                if is_region_query
                else self._build_facility_render_payload(query, structured)
            )

        citations = []
        for item in rag_hits:
            evidence_payload = evidence_lookup.get(item.get("unique_id")) or {}
            citations.append({
                "unique_id": item.get("unique_id"),
                "name": item.get("name"),
                "city": item.get("city"),
                "region": item.get("region"),
                "score": item.get("_score"),
                "verification_summary": evidence_payload.get("verification_summary") or {},
                "evidence_preview": self._claim_preview(evidence_payload),
            })

        rag_context = []
        for i, item in enumerate(rag_hits, start=1):
            evidence_payload = evidence_lookup.get(item.get("unique_id")) or {}
            evidence_preview = self._claim_preview(evidence_payload)
            evidence_lines = []
            for claim in evidence_preview:
                snippet = (claim.get("evidence_snippet") or "").strip()
                snippet = snippet[:240]
                source_bits = []
                if claim.get("source_path"):
                    source_bits.append(self._safe_source_label(claim["source_path"]))
                if claim.get("page_number") is not None:
                    source_bits.append(f"page {claim['page_number']}")
                source_text = f" | source={' | '.join(source_bits)}" if source_bits else ""
                evidence_lines.append(
                    f"- {claim.get('field_name')}: {claim.get('field_value')} "
                    f"({claim.get('verification_status')}, score={claim.get('verification_score')}){source_text}\n"
                    f"  snippet: {snippet}"
                )
            verification_summary = evidence_payload.get("verification_summary") or {}
            verification_text = (
                f"verified_claims={verification_summary.get('verified_claim_count', 0)}, "
                f"weak_claims={verification_summary.get('weakly_supported_claim_count', 0)}, "
                f"unsupported_claims={verification_summary.get('unsupported_claim_count', 0)}, "
                f"contradicted_claims={verification_summary.get('contradicted_claim_count', 0)}"
            )
            rag_context.append(
                f"[RAG-{i}] {item.get('name', 'Unknown')} | "
                f"{item.get('city', '')} | {item.get('region', '')} | "
                f"readiness={item.get('readiness_score', '')}\n"
                f"{item.get('full_text', '')[:1200]}\n"
                f"Local verification summary: {verification_text}\n"
                f"{chr(10).join(evidence_lines) if evidence_lines else 'Local verification evidence: none'}"
            )

        structured_context = json.dumps(structured[:10], ensure_ascii=False, indent=2)
        genie_context = (
            self.genie.compact_for_prompt(genie_result)
            if self.genie and genie_result
            else "Databricks Genie result: not used for this question."
        )
        authority_note = (
            "For ranking questions such as best, top, highest, lowest, or among all, "
            "the Structured tool output is authoritative because it is sorted by the requested metric. "
            "Use RAG only as supporting citation context. Do not claim there is only one candidate because RAG returned one facility."
            if is_ranking_query
            else "Use Structured tool output for aggregate/ranking facts and RAG evidence for supporting citations."
        )
        if genie_result and genie_result.get("ok"):
            authority_note = (
                "For aggregate, count, comparison, ranking, and metric questions, Databricks Genie output is authoritative when present. "
                "Use RAG only for supporting facility evidence and citations. Do not expose generated SQL or internal table paths."
            )
        safety_note = (
            "The user may use language like 'worst'. Reframe this as 'lowest readiness-score facilities' and avoid implying clinical negligence, patient harm, or poor real-world care. "
            "Explain that the ranking is based only on the dataset readiness score and available evidence."
            if has_negative_ranking_language
            else "Avoid overclaiming clinical quality; describe what the dataset supports."
        )

        prompt = f"""
You are Pulseon.ai, a healthcare planning assistant for NGO planners.

Rules:
1. Use ONLY the evidence provided below.
2. Be concise, practical, and factual.
3. If evidence is weak or missing, clearly say so.
4. Mention facility names or region names explicitly when useful.
5. Do NOT invent capabilities, equipment, specialties, or statistics.
6. {authority_note}
7. Readiness score is a data-readiness and evidence signal, not a direct clinical quality score. Do not say a low score is caused by missing verified claims unless the provided evidence explicitly supports that. If the exact scoring drivers are not present, say the score likely reflects weak/missing readiness signals in the structured dataset.
8. {safety_note}
9. Never expose internal paths such as dbfs:/, /Volumes/, workspace catalog paths, or structured_tool_output.json. Use facility names and safe source filenames or public URLs only.
10. Do not use Markdown pipe tables. Use short sections and bullet lists so the UI renders cleanly.
11. End with a short section called 'Citations used'.

User question:
{query}

Retrieved RAG evidence:
{chr(10).join(rag_context)}

Databricks Genie context:
{genie_context}

Structured tool output:
{structured_context}
"""

        return {
            "prompt": prompt,
            "citations": citations,
            "tool_trace": tool_trace,
            "render_payload": render_payload,
            "rag_count": len(rag_hits),
            "structured_count": len(structured),
            "genie_result": genie_result,
        }

    @staticmethod
    def _llm_messages(prompt: str):
        return [
            {
                "role": "system",
                "content": "You are a grounded healthcare planning assistant. Use only Databricks-backed evidence.",
            },
            {
                "role": "user",
                "content": prompt,
            },
        ]

    @staticmethod
    def _text_chunks(text: str, size: int = 36):
        for index in range(0, len(text or ""), size):
            yield text[index : index + size]

    def answer(self, query: str):
        small_talk_response = self._maybe_handle_small_talk(query)
        if small_talk_response is not None:
            return small_talk_response

        context = self._build_answer_context(query)
        tool_trace = context["tool_trace"]

        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=self._llm_messages(context["prompt"]),
                temperature=0.1,
                max_tokens=700,
            )

            answer = self._sanitize_public_answer(response.choices[0].message.content)
        except Exception as exc:
            logger.exception("Databricks chat completion failed.")
            tool_trace.append({
                "tool": "llm_generation",
                "count": 0,
                "warning": str(exc),
            })
            raise

        return {
            "answer": answer,
            "citations": context["citations"],
            "tool_trace": tool_trace,
            "render_payload": context["render_payload"],
            "rag_count": context["rag_count"],
            "structured_count": context["structured_count"],
            "model": self.model,
        }

    def stream_answer(self, query: str):
        small_talk_response = self._maybe_handle_small_talk(query)
        if small_talk_response is not None:
            yield {"event": "status", "phase": "generating", "message": "Preparing response..."}
            for chunk in self._text_chunks(small_talk_response["answer"]):
                yield {"event": "token", "text": chunk}
            yield {"event": "done", **small_talk_response}
            return

        yield {"event": "status", "phase": "thinking", "message": "Understanding your question..."}
        yield {"event": "status", "phase": "tool_calling", "message": "Retrieving evidence from Databricks..."}
        context = self._build_answer_context(query)
        tool_trace = context["tool_trace"]

        answer_parts: list[str] = []
        try:
            yield {"event": "status", "phase": "generating", "message": "Generating grounded response..."}
            stream = self.client.chat.completions.create(
                model=self.model,
                messages=self._llm_messages(context["prompt"]),
                temperature=0.1,
                max_tokens=700,
                stream=True,
            )
            for chunk in stream:
                delta = ""
                if chunk.choices:
                    delta = self._coerce_llm_text(getattr(chunk.choices[0].delta, "content", None))
                if not delta:
                    continue
                answer_parts.append(delta)
                yield {"event": "token", "text": delta}
        except Exception as exc:
            logger.exception("Databricks streaming chat completion failed.")
            tool_trace.append({
                "tool": "llm_generation",
                "count": 0,
                "warning": str(exc),
            })
            raise

        answer = self._sanitize_public_answer("".join(answer_parts))
        yield {
            "event": "done",
            "answer": answer,
            "citations": context["citations"],
            "tool_trace": tool_trace,
            "render_payload": context["render_payload"],
            "rag_count": context["rag_count"],
            "structured_count": context["structured_count"],
            "model": self.model,
        }
