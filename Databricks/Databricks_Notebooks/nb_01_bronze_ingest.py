# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 01: Bronze ingest
# MAGIC Loads the uploaded CSV from the Unity Catalog volume into a Bronze Delta table.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import json
import mlflow
import re
from pyspark.sql import functions as F

if "sanitize_dataframe_columns" not in globals():
    def _fallback_sanitize_column_name(name):
        text = "" if name is None else str(name).strip()
        if not text:
            return "column"
        had_leading_underscore = text.startswith("_")
        text = re.sub(r"[ ,;{}()\n\t=]+", "_", text)
        text = re.sub(r"[^0-9A-Za-z_]", "_", text)
        text = re.sub(r"_+", "_", text).strip("_")
        if not text:
            text = "column"
        if had_leading_underscore:
            text = f"_{text}"
        if re.match(r"^[0-9]", text):
            text = f"col_{text}"
        return text

    def sanitize_dataframe_columns(df):
        seen = {}
        renamed = []
        for original in df.columns:
            base = _fallback_sanitize_column_name(original)
            count = seen.get(base, 0)
            candidate = base if count == 0 else f"{base}_{count + 1}"
            seen[base] = count + 1
            renamed.append((original, candidate))
        for original, candidate in renamed:
            if original != candidate:
                df = df.withColumnRenamed(original, candidate)
        return df, dict(renamed)

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("volume", "pulseon_raw")
dbutils.widgets.text("uploaded_file_path", "")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
UPLOADED_FILE_PATH = dbutils.widgets.get("uploaded_file_path")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
BRONZE_TABLE = f"{CATALOG}.{SCHEMA}.bronze_facilities_raw"

if not UPLOADED_FILE_PATH:
    raise ValueError("Set uploaded_file_path to the CSV file stored in the Databricks volume.")

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/etl/bronze_ingest")

with mlflow.start_run(run_name="bronze_ingest"):
    bronze_df = (
        spark.read.option("header", True)
        .option("multiLine", True)
        .option("escape", '"')
        .option("quote", '"')
        .csv(UPLOADED_FILE_PATH)
        .withColumn("_source_file", F.lit(UPLOADED_FILE_PATH))
        .withColumn("_ingested_at", F.current_timestamp())
    )

    bronze_df, column_mapping = sanitize_dataframe_columns(bronze_df)

    bronze_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(BRONZE_TABLE)

    row_count = bronze_df.count()
    mlflow.log_param("uploaded_file_path", UPLOADED_FILE_PATH)
    mlflow.log_metric("bronze_row_count", row_count)
    renamed_columns = {key: value for key, value in column_mapping.items() if key != value}
    if renamed_columns:
        mlflow.log_dict(renamed_columns, "column_renames.json")

    print(json.dumps({"bronze_table": BRONZE_TABLE, "row_count": row_count, "renamed_columns": renamed_columns}, indent=2))
