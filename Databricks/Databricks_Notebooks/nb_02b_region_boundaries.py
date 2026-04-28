# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 02b: Region boundaries ingest
# MAGIC Loads the real Ghana regional GeoJSON into Delta and computes polygon centroids for downstream desert mapping.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import mlflow
from pyspark.sql import functions as F

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("volume", "pulseon_raw")
dbutils.widgets.text("region_geojson_path", "")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
REGION_GEOJSON_PATH = dbutils.widgets.get("region_geojson_path")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

if not safe_text(REGION_GEOJSON_PATH):
    REGION_GEOJSON_PATH = f"/Volumes/{CATALOG}/{SCHEMA}/{VOLUME}/reference/ghana_regions.geojson"

REGION_BOUNDARIES_TABLE = f"{CATALOG}.{SCHEMA}.region_boundaries"

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/etl/region_boundaries")

with mlflow.start_run(run_name="region_boundaries"):
    raw_geojson_df = spark.read.option("multiline", "true").json(REGION_GEOJSON_PATH)

    regions_df = (
        raw_geojson_df.select(F.explode("features").alias("feature"))
        .select(
            normalize_region_udf(F.col("feature.properties.shapeName")).alias("region"),
            F.col("feature.properties.shapeName").alias("region_name"),
            F.col("feature.properties.shapeISO").alias("shape_iso"),
            F.col("feature.properties.shapeID").alias("shape_id"),
            F.col("feature.properties.shapeGroup").alias("shape_group"),
            F.col("feature.properties.shapeType").alias("shape_type"),
            F.to_json(F.col("feature.geometry")).alias("geometry_json"),
        )
        .withColumn("centroid", geometry_centroid_udf(F.col("geometry_json")))
        .withColumn("centroid_lat", F.col("centroid.centroid_lat"))
        .withColumn("centroid_lng", F.col("centroid.centroid_lng"))
        .drop("centroid")
        .withColumn("source_path", F.lit(REGION_GEOJSON_PATH))
        .withColumn("updated_at", F.current_timestamp())
        .dropDuplicates(["region"])
    )

    regions_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(REGION_BOUNDARIES_TABLE)

    region_count = regions_df.count()
    mlflow.log_metric("region_count", region_count)
    print({"region_boundaries_table": REGION_BOUNDARIES_TABLE, "region_geojson_path": REGION_GEOJSON_PATH, "region_count": region_count})
