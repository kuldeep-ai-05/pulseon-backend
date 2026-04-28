# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 00: Unity Catalog and workspace setup
# MAGIC Creates the catalog, schema, volume, and baseline Delta tables used by the Pulseon pipeline.

# COMMAND ----------
import json

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("volume", "pulseon_raw")
dbutils.widgets.text("vector_search_endpoint", "pulseon-vs-endpoint")
dbutils.widgets.text("embedding_endpoint", "databricks-gte-large-en")
dbutils.widgets.text("llm_endpoint", "databricks-meta-llama-3-1-8b-instruct")
dbutils.widgets.text("registered_model_name", "workspace.pulseon.pulseon_agent")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
EMBEDDING_ENDPOINT = dbutils.widgets.get("embedding_endpoint")
LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
REGISTERED_MODEL_NAME = dbutils.widgets.get("registered_model_name")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

VOLUME_PATH = f"/Volumes/{CATALOG}/{SCHEMA}/{VOLUME}"
REGION_GEOJSON_DEFAULT_PATH = f"{VOLUME_PATH}/reference/ghana_regions.geojson"
RAW_DOCS_DEFAULT_PATH = f"{VOLUME_PATH}/raw_docs"

# COMMAND ----------
spark.sql(f"CREATE CATALOG IF NOT EXISTS {CATALOG}")
spark.sql(f"CREATE SCHEMA IF NOT EXISTS {CATALOG}.{SCHEMA}")
spark.sql(f"CREATE VOLUME IF NOT EXISTS {CATALOG}.{SCHEMA}.{VOLUME}")

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.pipeline_runs (
      run_id STRING,
      step STRING,
      status STRING,
      started_at TIMESTAMP,
      finished_at TIMESTAMP,
      details STRING
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.inference_log (
      event_ts TIMESTAMP,
      question STRING,
      answer STRING,
      citations_json STRING,
      thread_id STRING,
      model_name STRING,
      model_variant STRING,
      region_hint STRING,
      request_id STRING
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.eval_runs (
      eval_ts TIMESTAMP,
      variant_name STRING,
      metric_name STRING,
      metric_value DOUBLE,
      notes STRING
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.region_boundaries (
      region STRING,
      region_name STRING,
      shape_iso STRING,
      shape_id STRING,
      shape_group STRING,
      shape_type STRING,
      geometry_json STRING,
      centroid_lat DOUBLE,
      centroid_lng DOUBLE,
      source_path STRING,
      updated_at TIMESTAMP
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.bronze_documents_raw (
      document_id STRING,
      source_path STRING,
      source_file_name STRING,
      source_extension STRING,
      source_modification_time TIMESTAMP,
      source_length_bytes BIGINT,
      mime_type STRING,
      input_kind STRING,
      raw_text STRING,
      raw_text_length BIGINT,
      page_count INT,
      section_count INT,
      extraction_status STRING,
      extraction_notes STRING,
      content_sha1 STRING,
      metadata_json STRING,
      ingested_at TIMESTAMP
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.silver_document_chunks (
      chunk_id STRING,
      document_id STRING,
      chunk_index INT,
      chunk_text STRING,
      page_number INT,
      section_label STRING,
      source_path STRING,
      source_extension STRING,
      chunk_sha1 STRING,
      created_at TIMESTAMP
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.silver_extracted_entities (
      entity_id STRING,
      linked_unique_id STRING,
      document_id STRING,
      chunk_id STRING,
      entity_type STRING,
      canonical_name STRING,
      normalized_region STRING,
      normalized_city STRING,
      payload_json STRING,
      confidence_score DOUBLE,
      extraction_method STRING,
      source_path STRING,
      created_at TIMESTAMP
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.silver_extracted_claims (
      claim_id STRING,
      entity_id STRING,
      linked_unique_id STRING,
      document_id STRING,
      chunk_id STRING,
      field_name STRING,
      field_value STRING,
      value_type STRING,
      evidence_id STRING,
      evidence_snippet STRING,
      page_number INT,
      source_path STRING,
      extraction_method STRING,
      confidence_score DOUBLE,
      created_at TIMESTAMP
    ) USING DELTA
    """
)

spark.sql(
    f"""
    CREATE TABLE IF NOT EXISTS {CATALOG}.{SCHEMA}.silver_verified_claims (
      claim_id STRING,
      entity_id STRING,
      linked_unique_id STRING,
      document_id STRING,
      chunk_id STRING,
      field_name STRING,
      field_value STRING,
      value_type STRING,
      evidence_id STRING,
      evidence_snippet STRING,
      page_number INT,
      source_path STRING,
      verification_status STRING,
      verification_score DOUBLE,
      verification_notes STRING,
      supporting_evidence_json STRING,
      contradicting_evidence_json STRING,
      usable_in_gold BOOLEAN,
      verified_at TIMESTAMP
    ) USING DELTA
    """
)

dbutils.fs.mkdirs(f"{VOLUME_PATH}/raw")
dbutils.fs.mkdirs(f"{VOLUME_PATH}/raw_docs")
dbutils.fs.mkdirs(f"{VOLUME_PATH}/reference")
dbutils.fs.mkdirs(f"{VOLUME_PATH}/vectors")
dbutils.fs.mkdirs(f"{VOLUME_PATH}/eval")

print(
    json.dumps(
        {
            "catalog": CATALOG,
            "schema": SCHEMA,
            "volume": VOLUME,
            "volume_path": VOLUME_PATH,
            "region_geojson_default_path": REGION_GEOJSON_DEFAULT_PATH,
            "raw_docs_default_path": RAW_DOCS_DEFAULT_PATH,
            "vector_search_endpoint": VECTOR_SEARCH_ENDPOINT,
            "embedding_endpoint": EMBEDDING_ENDPOINT,
            "llm_endpoint": LLM_ENDPOINT,
            "registered_model_name": REGISTERED_MODEL_NAME,
            "experiment_root": EXPERIMENT_ROOT,
        },
        indent=2,
    )
)
