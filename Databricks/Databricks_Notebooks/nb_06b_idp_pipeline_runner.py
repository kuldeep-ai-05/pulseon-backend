# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 06b: IDP pipeline runner
# MAGIC Runs the additive raw-document IDP pipeline and optionally notifies the Django backend when complete.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import json
import time
from pyspark.sql import Row
from pyspark.sql import functions as F
from pyspark.sql import types as T

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("volume", "pulseon_raw")
dbutils.widgets.text("uploaded_file_path", "")
dbutils.widgets.dropdown("recursive_file_lookup", "true", ["true", "false"])
dbutils.widgets.text("region_geojson_path", "")
dbutils.widgets.text("upload_job_id", "")
dbutils.widgets.text("vector_search_endpoint", "pulseon-vs-endpoint")
dbutils.widgets.text("embedding_endpoint", "databricks-gte-large-en")
dbutils.widgets.text("vector_index_name", "")
dbutils.widgets.text("llm_endpoint", "databricks-meta-llama-3-1-8b-instruct")
dbutils.widgets.text("registered_model_name", "workspace.pulseon.pulseon_agent")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")
dbutils.widgets.text("backend_webhook_url", "")
dbutils.widgets.text("internal_api_token", "")
dbutils.widgets.text("max_document_count", "200")
dbutils.widgets.text("max_chunks_per_document", "12")
dbutils.widgets.text("chunk_size", "1600")
dbutils.widgets.text("chunk_overlap", "250")
dbutils.widgets.text("min_chunk_chars", "220")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
UPLOADED_FILE_PATH = dbutils.widgets.get("uploaded_file_path")
RECURSIVE_FILE_LOOKUP = dbutils.widgets.get("recursive_file_lookup")
REGION_GEOJSON_PATH = dbutils.widgets.get("region_geojson_path")
UPLOAD_JOB_ID = dbutils.widgets.get("upload_job_id")
VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
EMBEDDING_ENDPOINT = dbutils.widgets.get("embedding_endpoint")
VECTOR_INDEX_NAME = dbutils.widgets.get("vector_index_name")
LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
REGISTERED_MODEL_NAME = dbutils.widgets.get("registered_model_name")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
BACKEND_WEBHOOK_URL = dbutils.widgets.get("backend_webhook_url")
INTERNAL_API_TOKEN = dbutils.widgets.get("internal_api_token")
MAX_DOCUMENT_COUNT = dbutils.widgets.get("max_document_count")
MAX_CHUNKS_PER_DOCUMENT = dbutils.widgets.get("max_chunks_per_document")
CHUNK_SIZE = dbutils.widgets.get("chunk_size")
CHUNK_OVERLAP = dbutils.widgets.get("chunk_overlap")
MIN_CHUNK_CHARS = dbutils.widgets.get("min_chunk_chars")

PIPELINE_RUNS = f"{CATALOG}.{SCHEMA}.pipeline_runs"
PIPELINE_ID = str(int(time.time()))
STARTED_AT = time.time()

pipeline_runs_schema = T.StructType(
    [
        T.StructField("run_id", T.StringType(), True),
        T.StructField("step", T.StringType(), True),
        T.StructField("status", T.StringType(), True),
        T.StructField("started_at", T.TimestampType(), True),
        T.StructField("finished_at", T.TimestampType(), True),
        T.StructField("details", T.StringType(), True),
    ]
)


def _spark_sql_type_name(data_type):
    if isinstance(data_type, T.StringType):
        return "string"
    if isinstance(data_type, T.DoubleType):
        return "double"
    if isinstance(data_type, T.TimestampType):
        return "timestamp"
    if isinstance(data_type, T.BooleanType):
        return "boolean"
    if isinstance(data_type, T.IntegerType):
        return "int"
    if isinstance(data_type, T.LongType):
        return "bigint"
    if isinstance(data_type, T.FloatType):
        return "float"
    return data_type.simpleString()


def append_to_existing_table(table_name, df):
    target_schema = spark.table(table_name).schema
    for field in target_schema.fields:
        if field.name not in df.columns:
            df = df.withColumn(field.name, F.lit(None).cast(_spark_sql_type_name(field.dataType)))

    ordered_df = df.select(
        *[
            F.col(field.name).cast(_spark_sql_type_name(field.dataType)).alias(field.name)
            for field in target_schema.fields
        ]
    )
    ordered_df.write.mode("append").insertInto(table_name)


shared_args = {
    "catalog": CATALOG,
    "schema": SCHEMA,
    "volume": VOLUME,
    "uploaded_file_path": UPLOADED_FILE_PATH,
    "recursive_file_lookup": RECURSIVE_FILE_LOOKUP,
    "region_geojson_path": REGION_GEOJSON_PATH,
    "vector_search_endpoint": VECTOR_SEARCH_ENDPOINT,
    "embedding_endpoint": EMBEDDING_ENDPOINT,
    "vector_index_name": VECTOR_INDEX_NAME,
    "llm_endpoint": LLM_ENDPOINT,
    "registered_model_name": REGISTERED_MODEL_NAME,
    "experiment_root": EXPERIMENT_ROOT,
    "max_document_count": MAX_DOCUMENT_COUNT,
    "max_chunks_per_document": MAX_CHUNKS_PER_DOCUMENT,
    "chunk_size": CHUNK_SIZE,
    "chunk_overlap": CHUNK_OVERLAP,
    "min_chunk_chars": MIN_CHUNK_CHARS,
}

steps = [
    ("nb_00_uc_setup", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "vector_search_endpoint", "embedding_endpoint", "llm_endpoint", "registered_model_name", "experiment_root"}}),
    ("nb_01b_bronze_docs_ingest", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "uploaded_file_path", "recursive_file_lookup", "experiment_root"}}),
    ("nb_02c_idp_extract", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "llm_endpoint", "experiment_root", "max_document_count", "max_chunks_per_document", "chunk_size", "chunk_overlap", "min_chunk_chars"}}),
    ("nb_02d_verify_claims", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "experiment_root"}}),
    ("nb_02b_region_boundaries", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "region_geojson_path", "experiment_root"}}),
    ("nb_03_gold_build", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "experiment_root"}}),
    ("nb_04_vector_index", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "vector_search_endpoint", "vector_index_name", "embedding_endpoint", "experiment_root"}}),
    ("nb_05_llm_evaluate", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "vector_search_endpoint", "vector_index_name", "llm_endpoint", "registered_model_name", "experiment_root"}}),
]

results = []
success = True

for step_name, arguments in steps:
    step_started = time.time()
    status = "success"
    details = ""
    try:
        dbutils.notebook.run(f"./{step_name}", timeout_seconds=0, arguments=arguments)
    except Exception as exc:
        status = "failed"
        success = False
        details = str(exc)
    finally:
        pipeline_df = spark.createDataFrame(
            [
                Row(
                    run_id=PIPELINE_ID,
                    step=step_name,
                    status=status,
                    started_at=None,
                    finished_at=None,
                    details=details,
                )
            ],
            schema=pipeline_runs_schema,
        ).withColumn("started_at", F.to_timestamp(F.lit(time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(step_started))))) \
         .withColumn("finished_at", F.current_timestamp())
        append_to_existing_table(PIPELINE_RUNS, pipeline_df)

        results.append({"step": step_name, "status": status, "details": details})
        if status == "failed":
            break

payload = {
    "success": success,
    "upload_job_id": UPLOAD_JOB_ID or None,
    "pipeline_mode": "idp_documents",
    "results": results,
    "duration_s": int(time.time() - STARTED_AT),
}

try:
    webhook_response = send_backend_webhook(BACKEND_WEBHOOK_URL, INTERNAL_API_TOKEN, payload)
except Exception as exc:
    webhook_response = {"ok": False, "error": str(exc)}

print(json.dumps({"pipeline_id": PIPELINE_ID, "payload": payload, "webhook_response": webhook_response}, indent=2))

if not success:
    raise RuntimeError(json.dumps(payload, indent=2))
