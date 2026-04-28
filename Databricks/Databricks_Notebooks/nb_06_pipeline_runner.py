# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 06: Pipeline runner
# MAGIC Runs the full Pulseon pipeline and optionally notifies the Django backend when complete.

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
dbutils.widgets.text("region_geojson_path", "")
dbutils.widgets.text("upload_job_id", "")
dbutils.widgets.text("vector_search_endpoint", "pulseon-vs-endpoint")
dbutils.widgets.text("embedding_endpoint", "databricks-gte-large-en")
dbutils.widgets.text("llm_endpoint", "databricks-meta-llama-3-1-8b-instruct")
dbutils.widgets.text("registered_model_name", "workspace.pulseon.pulseon_agent")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")
dbutils.widgets.text("backend_webhook_url", "")
dbutils.widgets.text("internal_api_token", "")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
UPLOADED_FILE_PATH = dbutils.widgets.get("uploaded_file_path")
REGION_GEOJSON_PATH = dbutils.widgets.get("region_geojson_path")
UPLOAD_JOB_ID = dbutils.widgets.get("upload_job_id")
VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
EMBEDDING_ENDPOINT = dbutils.widgets.get("embedding_endpoint")
LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
REGISTERED_MODEL_NAME = dbutils.widgets.get("registered_model_name")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
BACKEND_WEBHOOK_URL = dbutils.widgets.get("backend_webhook_url")
INTERNAL_API_TOKEN = dbutils.widgets.get("internal_api_token")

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
    "region_geojson_path": REGION_GEOJSON_PATH,
    "vector_search_endpoint": VECTOR_SEARCH_ENDPOINT,
    "embedding_endpoint": EMBEDDING_ENDPOINT,
    "llm_endpoint": LLM_ENDPOINT,
    "registered_model_name": REGISTERED_MODEL_NAME,
    "experiment_root": EXPERIMENT_ROOT,
}

steps = [
    ("nb_00_uc_setup", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "vector_search_endpoint", "embedding_endpoint", "llm_endpoint", "registered_model_name", "experiment_root"}}),
    ("nb_01_bronze_ingest", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "uploaded_file_path", "experiment_root"}}),
    ("nb_02_silver_clean", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "experiment_root"}}),
    ("nb_02b_region_boundaries", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "volume", "region_geojson_path", "experiment_root"}}),
    ("nb_03_gold_build", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "experiment_root"}}),
    ("nb_04_vector_index", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "vector_search_endpoint", "embedding_endpoint", "experiment_root"}}),
    ("nb_05_llm_evaluate", {k: v for k, v in shared_args.items() if k in {"catalog", "schema", "vector_search_endpoint", "llm_endpoint", "registered_model_name", "experiment_root"}}),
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
