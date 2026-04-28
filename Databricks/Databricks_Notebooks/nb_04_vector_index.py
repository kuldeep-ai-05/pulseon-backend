# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 04: Databricks Vector Search index
# MAGIC Creates chunked facility documents and a Delta Sync Vector Search index.

# COMMAND ----------
# MAGIC %pip install -U databricks-vectorsearch "mlflow[databricks]>=3.1.0" pandas requests

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import mlflow
import math
from datetime import timedelta
from pyspark.sql import Row
from pyspark.sql import functions as F

try:
    chunk_text
    stable_chunk_id
    wait_for
except NameError:
    import hashlib
    import time

    def _safe_text(value):
        if value is None:
            return ""
        text = str(value).strip()
        if not text or text.lower() == "null":
            return ""
        return text

    def chunk_text(text, chunk_size=1100, chunk_overlap=150):
        text = _safe_text(text)
        if not text:
            return []
        if len(text) <= chunk_size:
            return [text]
        chunks = []
        start = 0
        while start < len(text):
            end = min(len(text), start + chunk_size)
            chunks.append(text[start:end])
            if end == len(text):
                break
            start = max(0, end - chunk_overlap)
        return chunks

    def stable_chunk_id(*parts):
        raw = "||".join(_safe_text(part) for part in parts)
        return hashlib.sha1(raw.encode("utf-8")).hexdigest()

    def wait_for(predicate, description="resource", timeout_s=1200, sleep_s=20):
        started = time.time()
        last_error = None
        while time.time() - started < timeout_s:
            try:
                value = predicate()
                if value:
                    return value
            except Exception as exc:
                last_error = exc
            time.sleep(sleep_s)
        if last_error:
            raise TimeoutError(f"Timed out waiting for {description}: {last_error}") from last_error
        raise TimeoutError(f"Timed out waiting for {description}")

try:
    from databricks.vector_search.client import VectorSearchClient
except ModuleNotFoundError as exc:
    raise ModuleNotFoundError(
        "The Databricks Vector Search SDK is not available in this notebook session. "
        "Let the %pip cell finish, then rerun this notebook once if your runtime requires a Python restart."
    ) from exc

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("vector_search_endpoint", "pulseon-vs-endpoint")
dbutils.widgets.text("embedding_endpoint", "databricks-gte-large-en")
dbutils.widgets.text("vector_index_name", "")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
EMBEDDING_ENDPOINT = dbutils.widgets.get("embedding_endpoint")
VECTOR_INDEX_NAME = dbutils.widgets.get("vector_index_name")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

GOLD_FACILITIES = f"{CATALOG}.{SCHEMA}.gold_facilities"
VERIFIED_CLAIMS_TABLE = f"{CATALOG}.{SCHEMA}.silver_verified_claims"
CHUNK_TABLE = f"{CATALOG}.{SCHEMA}.gold_facility_chunks"
VS_INDEX_NAME = VECTOR_INDEX_NAME or f"{CATALOG}.{SCHEMA}.pulseon_facility_vs_index_v2"


chunk_schema = "chunk_id string, unique_id string, name string, city string, region string, risk_level string, readiness_score double, content string, content_type string, field_name string, verification_status string, source_path string, document_id string, page_number int"


def table_exists(table_name):
    try:
        spark.table(table_name).limit(1).count()
        return True
    except Exception:
        return False


def safe_float(value, default=0.0):
    try:
        numeric = float(value)
        if math.isnan(numeric) or math.isinf(numeric):
            return default
        return numeric
    except Exception:
        return default


def safe_int(value):
    try:
        numeric = float(value)
        if math.isnan(numeric) or math.isinf(numeric):
            return None
        return int(numeric)
    except Exception:
        return None

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/rag/vector_index")

with mlflow.start_run(run_name="vector_index"):
    facilities_pdf = spark.table(GOLD_FACILITIES).select(
        "unique_id",
        "name",
        "address_city",
        "address_stateOrRegion",
        "risk_level",
        "readiness_score",
        "full_text",
    ).toPandas()

    if facilities_pdf.empty:
        raise RuntimeError(f"No rows found in {GOLD_FACILITIES}. Run the upstream notebooks first.")

    rows = []
    for record in facilities_pdf.to_dict(orient="records"):
        chunks = chunk_text(record.get("full_text"), chunk_size=1100, chunk_overlap=150)
        if not chunks:
            continue
        for idx, chunk in enumerate(chunks):
            rows.append(
                {
                    "chunk_id": stable_chunk_id(record.get("unique_id"), idx, chunk),
                    "unique_id": record.get("unique_id"),
                    "name": record.get("name"),
                    "city": record.get("address_city"),
                    "region": record.get("address_stateOrRegion"),
                    "risk_level": record.get("risk_level"),
                    "readiness_score": safe_float(record.get("readiness_score")),
                    "content": chunk,
                    "content_type": "facility_summary",
                    "field_name": None,
                    "verification_status": None,
                    "source_path": None,
                    "document_id": None,
                    "page_number": None,
                }
            )

    evidence_chunk_count = 0
    if table_exists(VERIFIED_CLAIMS_TABLE):
        evidence_pdf = (
            spark.table(VERIFIED_CLAIMS_TABLE)
            .filter(F.col("verification_status").isin("verified", "weakly_supported"))
            .filter(F.col("linked_unique_id").isNotNull())
            .join(
                spark.table(GOLD_FACILITIES).select(
                    F.col("unique_id").alias("facility_unique_id"),
                    F.col("name").alias("facility_name"),
                    F.col("address_city").alias("facility_city"),
                    F.col("address_stateOrRegion").alias("facility_region"),
                    F.col("risk_level").alias("facility_risk_level"),
                    F.col("readiness_score").alias("facility_readiness_score"),
                ),
                F.col("linked_unique_id") == F.col("facility_unique_id"),
                "inner",
            )
            .select(
                "linked_unique_id",
                "document_id",
                "field_name",
                "field_value",
                "verification_status",
                "evidence_snippet",
                "source_path",
                "page_number",
                "facility_name",
                "facility_city",
                "facility_region",
                "facility_risk_level",
                "facility_readiness_score",
                "evidence_id",
            )
            .toPandas()
        )

        for record in evidence_pdf.to_dict(orient="records"):
            snippet = str(record.get("evidence_snippet") or "").strip()
            content = (
                f"Evidence for {record.get('facility_name')} in {record.get('facility_region')}: "
                f"{record.get('field_name')} = {record.get('field_value')}. "
                f"Verification status: {record.get('verification_status')}. "
                f"Source path: {record.get('source_path')}. "
                f"Evidence snippet: {snippet}"
            ).strip()
            rows.append(
                {
                    "chunk_id": stable_chunk_id(
                        record.get("linked_unique_id"),
                        record.get("document_id"),
                        record.get("field_name"),
                        record.get("field_value"),
                        record.get("evidence_id"),
                    ),
                    "unique_id": record.get("linked_unique_id"),
                    "name": record.get("facility_name"),
                    "city": record.get("facility_city"),
                    "region": record.get("facility_region"),
                    "risk_level": record.get("facility_risk_level"),
                    "readiness_score": safe_float(record.get("facility_readiness_score")),
                    "content": content,
                    "content_type": "verified_claim_evidence",
                    "field_name": record.get("field_name"),
                    "verification_status": record.get("verification_status"),
                    "source_path": record.get("source_path"),
                    "document_id": record.get("document_id"),
                    "page_number": safe_int(record.get("page_number")),
                }
            )
        evidence_chunk_count = len(evidence_pdf.index)

    if not rows:
        raise RuntimeError("Chunk generation produced zero rows. Check that full_text is populated in gold_facilities.")

    chunk_df = spark.createDataFrame((Row(**row) for row in rows), schema=chunk_schema)
    chunk_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(CHUNK_TABLE)
    spark.sql(f"ALTER TABLE {CHUNK_TABLE} SET TBLPROPERTIES (delta.enableChangeDataFeed = true)")

    vsc = VectorSearchClient(disable_notice=True)

    if not vsc.endpoint_exists(VECTOR_SEARCH_ENDPOINT):
        vsc.create_endpoint_and_wait(
            name=VECTOR_SEARCH_ENDPOINT,
            endpoint_type="STANDARD",
            timeout=timedelta(minutes=60),
        )
    else:
        vsc.wait_for_endpoint(VECTOR_SEARCH_ENDPOINT, timeout=timedelta(minutes=60))

    if not vsc.index_exists(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VS_INDEX_NAME):
        index = vsc.create_delta_sync_index_and_wait(
            endpoint_name=VECTOR_SEARCH_ENDPOINT,
            index_name=VS_INDEX_NAME,
            source_table_name=CHUNK_TABLE,
            primary_key="chunk_id",
            pipeline_type="TRIGGERED",
            embedding_source_column="content",
            embedding_model_endpoint_name=EMBEDDING_ENDPOINT,
            columns_to_sync=[
                "unique_id",
                "name",
                "city",
                "region",
                "risk_level",
                "readiness_score",
                "content",
                "content_type",
                "field_name",
                "verification_status",
                "source_path",
                "document_id",
                "page_number",
            ],
            timeout=timedelta(hours=6),
        )
    else:
        index = vsc.get_index(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VS_INDEX_NAME)
        index.wait_until_ready(timeout=timedelta(hours=6))

    index.sync()
    index.wait_until_ready(timeout=timedelta(hours=6), wait_for_updates=True)

    mlflow.log_metric("chunk_count", chunk_df.count())
    mlflow.log_metric("evidence_chunk_count", evidence_chunk_count)
    print({"chunk_table": CHUNK_TABLE, "index_name": VS_INDEX_NAME, "endpoint": VECTOR_SEARCH_ENDPOINT})
