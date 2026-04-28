# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 02: Silver clean
# MAGIC Standardizes schema, parses list-like fields, and deduplicates the bronze dataset.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import mlflow
from pyspark.sql import Window
from pyspark.sql import functions as F

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

BRONZE_TABLE = f"{CATALOG}.{SCHEMA}.bronze_facilities_raw"
SILVER_TABLE = f"{CATALOG}.{SCHEMA}.silver_facilities"

array_columns = [
    "phone_numbers",
    "websites",
    "affiliationTypeIds",
    "countries",
    "specialties",
    "procedure",
    "equipment",
    "capability",
]

int_columns = ["yearEstablished", "area", "numberDoctors", "capacity"]
bool_columns = ["acceptsVolunteers"]

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/etl/silver_clean")

with mlflow.start_run(run_name="silver_clean"):
    df = spark.table(BRONZE_TABLE)
    ingested_at_column = "_ingested_at" if "_ingested_at" in df.columns else "ingested_at"

    def ensure_text_column(df, column_name):
        if column_name not in df.columns:
            return df.withColumn(column_name, F.lit(None).cast("string"))
        return df

    def ensure_numeric_column(df, column_name):
        if column_name not in df.columns:
            return df.withColumn(column_name, F.lit(None).cast("double"))
        return df

    def ensure_array_column(df, column_name):
        if column_name not in df.columns:
            return df.withColumn(column_name, F.array().cast("array<string>"))
        return df

    def safe_int_column(column_name):
        return F.when(
            F.trim(F.lower(F.col(column_name).cast("string"))).isin("", "null", "none", "nan"),
            F.lit(None).cast("int"),
        ).otherwise(F.expr(f"try_cast({column_name} as int)"))

    for column_name in [
        "unique_id",
        "source_url",
        "name",
        "address_country",
        "address_countryCode",
        "address_stateOrRegion",
        "address_city",
        "officialWebsite",
        "email",
        "address_line1",
        "description",
    ]:
        df = ensure_text_column(df, column_name)

    for column_name in ["latitude", "longitude"]:
        df = ensure_numeric_column(df, column_name)

    for column_name in ["phone_numbers"]:
        df = ensure_array_column(df, column_name)

    for column_name in array_columns:
        if column_name in df.columns:
            df = df.withColumn(column_name, parse_array_udf(F.col(column_name)))

    for column_name in int_columns:
        if column_name in df.columns:
            df = df.withColumn(column_name, safe_int_column(column_name))

    for column_name in bool_columns:
        if column_name in df.columns:
            df = df.withColumn(
                column_name,
                F.when(F.lower(F.col(column_name)).isin("true", "1", "yes"), F.lit(True)).otherwise(F.lit(False)),
            )

    def normalized_key(column_name):
        return F.regexp_replace(
            F.lower(F.trim(F.coalesce(F.col(column_name).cast("string"), F.lit("")))),
            r"\s+",
            " ",
        )

    df = (
        df.withColumn("unique_id", F.coalesce(F.col("unique_id"), F.sha2(F.concat_ws("||", F.col("source_url"), F.col("name")), 256)))
        .withColumn("address_country", F.coalesce(F.col("address_country"), F.lit("Ghana")))
        .withColumn("address_countryCode", F.coalesce(F.col("address_countryCode"), F.lit("GH")))
        .withColumn("address_stateOrRegion", normalize_region_udf(F.col("address_stateOrRegion")))
        .withColumn("address_city", F.initcap(F.col("address_city")))
        .withColumn("name", F.trim(F.col("name")))
        .withColumn("officialWebsite", F.regexp_replace(F.coalesce(F.col("officialWebsite"), F.lit("")), r"^https?://", ""))
        .withColumn("updated_at", F.current_timestamp())
    )

    initial_row_count = df.count()

    name_key = normalized_key("name")
    line1_key = normalized_key("address_line1")
    city_key = normalized_key("address_city")
    region_key = normalized_key("address_stateOrRegion")
    country_key = normalized_key("address_country")

    has_location_signal = (
        (F.length(line1_key) > 0)
        | ((F.length(city_key) > 0) & (F.length(region_key) > 0))
        | ((F.length(city_key) > 0) & (F.length(country_key) > 0))
    )

    natural_dedupe_key = F.when(
        (F.length(name_key) > 0) & has_location_signal,
        F.sha2(F.concat_ws("||", name_key, line1_key, city_key, region_key, country_key), 256),
    )

    completeness_score = (
        F.when(F.length(F.coalesce(F.col("source_url").cast("string"), F.lit(""))) > 0, 4).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("officialWebsite").cast("string"), F.lit(""))) > 0, 3).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("email").cast("string"), F.lit(""))) > 0, 2).otherwise(0)
        + F.when(F.size(F.coalesce(F.col("phone_numbers"), F.array().cast("array<string>"))) > 0, 2).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("address_line1").cast("string"), F.lit(""))) > 0, 3).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("address_city").cast("string"), F.lit(""))) > 0, 2).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("address_stateOrRegion").cast("string"), F.lit(""))) > 0, 2).otherwise(0)
        + F.when(F.col("latitude").isNotNull() & F.col("longitude").isNotNull(), 3).otherwise(0)
        + F.when(F.length(F.coalesce(F.col("description").cast("string"), F.lit(""))) > 0, 1).otherwise(0)
    )

    df = (
        df.withColumn("_natural_dedupe_key", natural_dedupe_key)
        .withColumn("_dedupe_key", F.coalesce(F.col("_natural_dedupe_key"), F.col("unique_id")))
        .withColumn("_completeness_score", completeness_score.cast("int"))
    )

    dedupe_window = Window.partitionBy("_dedupe_key").orderBy(
        F.col("_completeness_score").desc(),
        F.col(ingested_at_column).desc_nulls_last(),
        F.col("unique_id").asc_nulls_last(),
    )
    df = (
        df.withColumn("_row_num", F.row_number().over(dedupe_window))
        .filter(F.col("_row_num") == 1)
        .drop("_row_num", "_natural_dedupe_key", "_dedupe_key", "_completeness_score")
    )

    df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(SILVER_TABLE)

    row_count = df.count()
    mlflow.log_metric("silver_initial_row_count", initial_row_count)
    mlflow.log_metric("silver_row_count", row_count)
    mlflow.log_metric("silver_redundant_rows_removed", max(initial_row_count - row_count, 0))
    print({"silver_table": SILVER_TABLE, "row_count": row_count})
