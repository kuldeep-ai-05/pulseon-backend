import logging
import json
from collections import Counter, defaultdict
from django.core.management.base import BaseCommand
from django.conf import settings

logger = logging.getLogger("apps.facilities")

MAX_SYNCED_VERIFIED_CLAIMS = 25


def _safe_json_loads(value, default):
    if value in (None, ""):
        return default
    if isinstance(value, (list, dict)):
        return value
    try:
        parsed = json.loads(value)
        return parsed if isinstance(parsed, type(default)) else default
    except Exception:
        return default


def _safe_int(value, default=None):
    try:
        if value is None or value == "":
            return default
        return int(value)
    except Exception:
        return default


def _claim_sort_key(claim):
    return (
        0 if claim.get("usable_in_gold") else 1,
        -(float(claim.get("verification_score") or 0)),
        claim.get("field_name") or "",
        claim.get("field_value") or "",
    )


def build_verified_claim_lookup(conn_kwargs, catalog, schema):
    try:
        from databricks import sql as dbsql
    except ImportError:
        return {}

    claim_query = f"""
        SELECT
            linked_unique_id,
            document_id,
            field_name,
            field_value,
            evidence_snippet,
            page_number,
            source_path,
            verification_status,
            verification_score,
            verification_notes,
            usable_in_gold,
            supporting_evidence_json,
            contradicting_evidence_json
        FROM {catalog}.{schema}.silver_verified_claims
        WHERE linked_unique_id IS NOT NULL
    """

    try:
        with dbsql.connect(**conn_kwargs) as conn:
            with conn.cursor() as cur:
                cur.execute(claim_query)
                rows = cur.fetchall()
                columns = [c[0] for c in cur.description]
    except Exception as exc:
        logger.warning("Skipping verified claim sync because silver_verified_claims could not be queried: %s", exc)
        return {}

    grouped_claims = defaultdict(list)

    for row in rows:
        data = dict(zip(columns, row))
        unique_id = str(data.get("linked_unique_id") or "").strip()
        if not unique_id:
            continue

        claim = {
            "field_name": data.get("field_name"),
            "field_value": data.get("field_value"),
            "verification_status": data.get("verification_status"),
            "verification_score": float(data.get("verification_score") or 0),
            "verification_notes": data.get("verification_notes"),
            "evidence_snippet": data.get("evidence_snippet"),
            "page_number": _safe_int(data.get("page_number")),
            "source_path": data.get("source_path"),
            "document_id": data.get("document_id"),
            "usable_in_gold": bool(data.get("usable_in_gold")),
            "supporting_evidence": _safe_json_loads(data.get("supporting_evidence_json"), []),
            "contradicting_evidence": _safe_json_loads(data.get("contradicting_evidence_json"), []),
        }
        grouped_claims[unique_id].append(claim)

    lookup = {}
    for unique_id, claims in grouped_claims.items():
        ordered_claims = sorted(claims, key=_claim_sort_key)
        status_counts = Counter(
            (claim.get("verification_status") or "unknown")
            for claim in ordered_claims
        )
        distinct_fields = []
        seen_fields = set()
        source_paths = set()
        document_ids = set()

        for claim in ordered_claims:
            field_name = str(claim.get("field_name") or "").strip()
            if field_name and field_name not in seen_fields:
                seen_fields.add(field_name)
                distinct_fields.append(field_name)
            if claim.get("source_path"):
                source_paths.add(claim["source_path"])
            if claim.get("document_id"):
                document_ids.add(claim["document_id"])

        lookup[unique_id] = {
            "verification_summary": {
                "total_claims": len(ordered_claims),
                "verified_claim_count": status_counts.get("verified", 0),
                "weakly_supported_claim_count": status_counts.get("weakly_supported", 0),
                "unsupported_claim_count": status_counts.get("unsupported", 0),
                "contradicted_claim_count": status_counts.get("contradicted", 0),
                "usable_in_gold_count": sum(1 for claim in ordered_claims if claim.get("usable_in_gold")),
                "evidence_source_count": len(source_paths),
                "document_count": len(document_ids),
                "top_verified_fields": distinct_fields[:8],
            },
            "verified_claims": ordered_claims[:MAX_SYNCED_VERIFIED_CLAIMS],
        }

    return lookup


class Command(BaseCommand):
    help = "Sync Unity Catalog Gold tables → Django DB"

    def add_arguments(self, parser):
        parser.add_argument("--full", action="store_true")
        parser.add_argument("--limit", type=int, default=None)
        parser.add_argument("--catalog", type=str, default="")
        parser.add_argument("--schema", type=str, default="")
        parser.add_argument("--skip-deserts", action="store_true")

    def handle(self, *args, **options):
        host = settings.DATABRICKS_HOST.replace("https://", "").rstrip("/")
        token = settings.DATABRICKS_TOKEN
        wh_id = settings.DATABRICKS_SQL_WAREHOUSE
        catalog = options.get("catalog") or settings.DATABRICKS_UC_CATALOG
        schema = options.get("schema") or settings.DATABRICKS_UC_SCHEMA

        if not all([host, token, wh_id, catalog, schema]):
            self.stderr.write(
                "Set DATABRICKS_HOST, DATABRICKS_TOKEN, "
                "DATABRICKS_SQL_WAREHOUSE_ID, DATABRICKS_UC_CATALOG, and DATABRICKS_UC_SCHEMA"
            )
            return

        try:
            from databricks import sql as dbsql
        except ImportError:
            self.stderr.write("Run: pip install databricks-sql-connector")
            return

        conn_kwargs = dict(
            server_hostname=host,
            http_path=f"/sql/1.0/warehouses/{wh_id}",
            access_token=token,
        )

        gold_query = f"""
            SELECT
                unique_id,
                source_url,
                name,
                organization_type,
                phone_numbers,
                email,
                websites,
                officialWebsite,
                yearEstablished,
                acceptsVolunteers,
                facebookLink,
                twitterLink,
                linkedinLink,
                instagramLink,
                address_line1,
                address_line2,
                address_line3,
                address_city,
                address_stateOrRegion,
                address_zipOrPostcode,
                address_country,
                address_countryCode,
                facilityTypeId,
                operatorTypeId,
                affiliationTypeIds,
                description,
                area,
                numberDoctors,
                capacity,
                countries,
                missionStatement,
                organizationDescription,
                specialties,
                procedure,
                equipment,
                capability,
                readiness_score,
                risk_level,
                _suspicious_flag AS suspicious_capability_flag,
                full_text,
                latitude,
                longitude
            FROM {catalog}.{schema}.gold_facilities
            {"LIMIT " + str(options["limit"]) if options.get("limit") else ""}
        """

        desert_query = f"""
            SELECT
                region,
                facility_count,
                avg_score,
                critical_count,
                centroid_lat,
                centroid_lng,
                is_medical_desert
            FROM {catalog}.{schema}.gold_deserts
        """

        with dbsql.connect(**conn_kwargs) as conn:
            with conn.cursor() as cur:
                cur.execute(gold_query)
                rows = cur.fetchall()
                columns = [c[0] for c in cur.description]

        verified_claim_lookup = build_verified_claim_lookup(conn_kwargs, catalog, schema)

        self.stdout.write(f"Fetched {len(rows):,} rows")
        if verified_claim_lookup:
            self.stdout.write(f"Fetched verification metadata for {len(verified_claim_lookup):,} facilities")

        from facilities.services import save_facility_from_idp
        from facilities.models import Facility, MedicalDesert

        if options.get("full", False):
            n, _ = Facility.objects.all().delete()
            self.stdout.write(f"Full refresh: deleted {n:,} records")

        synced = 0
        errors = 0

        for row in rows:
            data = dict(zip(columns, row))

            for old, new in [
                ("address_stateorregion", "address_stateOrRegion"),
                ("officialwebsite", "officialWebsite"),
                ("yearestablished", "yearEstablished"),
                ("numberdoctors", "numberDoctors"),
                ("facilitytypeid", "facilityTypeId"),
                ("operatortypeid", "operatorTypeId"),
                ("affiliationtypeids", "affiliationTypeIds"),
                ("missionstatement", "missionStatement"),
                ("organizationdescription", "organizationDescription"),
                ("address_ziporpostcode", "address_zipOrPostcode"),
                ("address_countrycode", "address_countryCode"),
            ]:
                if old in data:
                    data[new] = data.pop(old)

            evidence_payload = verified_claim_lookup.get(str(data.get("unique_id") or ""))
            if evidence_payload:
                data.update(evidence_payload)

            try:
                save_facility_from_idp(data)
                synced += 1
            except Exception as e:
                errors += 1
                if errors <= 5:
                    logger.error(f"Error syncing {data.get('name', '?')}: {e}")

        self.stdout.write(
            self.style.SUCCESS(f"Facilities: {synced:,} synced, {errors} errors")
        )

        if not options.get("skip_deserts", False):
            with dbsql.connect(**conn_kwargs) as conn:
                with conn.cursor() as cur:
                    cur.execute(desert_query)
                    drows = cur.fetchall()
                    dcols = [c[0] for c in cur.description]

            desert_count = 0
            if options.get("full", False):
                MedicalDesert.objects.all().delete()
            for row in drows:
                d = dict(zip(dcols, row))
                MedicalDesert.objects.update_or_create(
                    region=d.get("region", "Unknown"),
                    defaults={
                        "country_code": "GH",
                        "facility_count": int(d.get("facility_count") or 0),
                        "avg_score": float(d.get("avg_score") or 0),
                        "critical_count": int(d.get("critical_count") or 0),
                        "is_medical_desert": bool(d.get("is_medical_desert", False)),
                        "centroid_lat": d.get("centroid_lat"),
                        "centroid_lng": d.get("centroid_lng"),
                    }
                )
                desert_count += 1

            self.stdout.write(
                self.style.SUCCESS(f"Deserts: {desert_count} regions synced")
            )
        else:
            self.stdout.write("Skipped desert sync")
