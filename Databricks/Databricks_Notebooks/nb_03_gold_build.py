# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 03: Gold build
# MAGIC Builds facility readiness metrics and a stronger region-level desert table.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import mlflow
import re
from pyspark.sql import types as T
from pyspark.sql import functions as F

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

SILVER_TABLE = f"{CATALOG}.{SCHEMA}.silver_facilities"
REGION_BOUNDARIES_TABLE = f"{CATALOG}.{SCHEMA}.region_boundaries"
VERIFIED_CLAIMS_TABLE = f"{CATALOG}.{SCHEMA}.silver_verified_claims"
GOLD_FACILITIES = f"{CATALOG}.{SCHEMA}.gold_facilities"
GOLD_DESERTS = f"{CATALOG}.{SCHEMA}.gold_deserts"
GOLD_REGION_DEBUG = f"{CATALOG}.{SCHEMA}.gold_region_debug"

# Rebuild notebook state from widgets if Databricks loses globals after partial reruns.
if not globals().get("EXPERIMENT_ROOT"):
    CATALOG = dbutils.widgets.get("catalog")
    SCHEMA = dbutils.widgets.get("schema")
    EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
    SILVER_TABLE = f"{CATALOG}.{SCHEMA}.silver_facilities"
    REGION_BOUNDARIES_TABLE = f"{CATALOG}.{SCHEMA}.region_boundaries"
    VERIFIED_CLAIMS_TABLE = f"{CATALOG}.{SCHEMA}.silver_verified_claims"
    GOLD_FACILITIES = f"{CATALOG}.{SCHEMA}.gold_facilities"
    GOLD_DESERTS = f"{CATALOG}.{SCHEMA}.gold_deserts"
    GOLD_REGION_DEBUG = f"{CATALOG}.{SCHEMA}.gold_region_debug"

if "normalize_region_udf" not in globals() or "official_region_udf" not in globals():
    REGION_CANONICAL_NAMES = {
        "ahafo": "Ahafo Region",
        "ashanti": "Ashanti Region",
        "bono": "Bono Region",
        "bono east": "Bono East Region",
        "central": "Central Region",
        "eastern": "Eastern Region",
        "greater accra": "Greater Accra Region",
        "north east": "North East Region",
        "northern": "Northern Region",
        "oti": "Oti Region",
        "savannah": "Savannah Region",
        "upper east": "Upper East Region",
        "upper west": "Upper West Region",
        "volta": "Volta Region",
        "western": "Western Region",
        "western north": "Western North Region",
    }

    def normalize_region_name(value):
        if value is None:
            return None
        text = re.sub(r"\s+", " ", str(value).strip().lower())
        mapping = {
            "ahafo": "ahafo",
            "ahafo region": "ahafo",
            "ashanti": "ashanti",
            "ashanti region": "ashanti",
            "bono": "bono",
            "bono region": "bono",
            "bono east": "bono east",
            "bono east region": "bono east",
            "central": "central",
            "central region": "central",
            "eastern": "eastern",
            "eastern region": "eastern",
            "greater accra": "greater accra",
            "greater accra region": "greater accra",
            "greater accra metropolitan area": "greater accra",
            "north east": "north east",
            "north east region": "north east",
            "northern": "northern",
            "northern region": "northern",
            "oti": "oti",
            "oti region": "oti",
            "savannah": "savannah",
            "savannah region": "savannah",
            "upper east": "upper east",
            "upper east region": "upper east",
            "upper west": "upper west",
            "upper west region": "upper west",
            "volta": "volta",
            "volta region": "volta",
            "western": "western",
            "western region": "western",
            "western north": "western north",
            "western north region": "western north",
        }
        return mapping.get(text, text.title())

    def official_region_name(value):
        normalized = normalize_region_name(value)
        if normalized is None:
            return None
        return REGION_CANONICAL_NAMES.get(normalized, str(normalized).title())

    normalize_region_udf = F.udf(normalize_region_name, T.StringType())
    official_region_udf = F.udf(official_region_name, T.StringType())

suspicious_patterns = [
    "miracle cure",
    "all diseases",
    "guaranteed cure",
    "instant cure",
    "100% cure",
    "every condition",
]
suspicious_regex = "|".join(re.escape(item) for item in suspicious_patterns)

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/etl/gold_build")

with mlflow.start_run(run_name="gold_build"):
    silver_df = spark.table(SILVER_TABLE)

    def table_exists(table_name):
        try:
            spark.table(table_name).limit(1).count()
            return True
        except Exception:
            return False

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
            return df.withColumn(column_name, F.array().cast(T.ArrayType(T.StringType())))
        return df

    def empty_string_array():
        return F.array().cast(T.ArrayType(T.StringType()))

    silver_df = ensure_text_column(silver_df, "name")
    silver_df = ensure_text_column(silver_df, "description")
    silver_df = ensure_text_column(silver_df, "organizationDescription")
    silver_df = ensure_text_column(silver_df, "officialWebsite")
    silver_df = ensure_text_column(silver_df, "email")
    silver_df = ensure_text_column(silver_df, "address_stateOrRegion")
    silver_df = ensure_array_column(silver_df, "phone_numbers")
    silver_df = ensure_array_column(silver_df, "specialties")
    silver_df = ensure_array_column(silver_df, "procedure")
    silver_df = ensure_array_column(silver_df, "equipment")
    silver_df = ensure_array_column(silver_df, "capability")
    silver_df = ensure_numeric_column(silver_df, "numberDoctors")
    silver_df = ensure_numeric_column(silver_df, "capacity")
    silver_df = ensure_numeric_column(silver_df, "latitude")
    silver_df = ensure_numeric_column(silver_df, "longitude")

    if table_exists(VERIFIED_CLAIMS_TABLE):
        verified_claims_df = spark.table(VERIFIED_CLAIMS_TABLE)

        status_metrics_df = verified_claims_df.groupBy("linked_unique_id").agg(
            F.sum(F.when(F.col("verification_status") == "verified", 1).otherwise(0)).alias("_verified_claim_count"),
            F.sum(F.when(F.col("verification_status") == "weakly_supported", 1).otherwise(0)).alias("_weak_claim_count"),
            F.sum(F.when(F.col("verification_status") == "unsupported", 1).otherwise(0)).alias("_unsupported_claim_count"),
            F.sum(F.when(F.col("verification_status") == "contradicted", 1).otherwise(0)).alias("_contradicted_claim_count"),
        )

        silver_df = silver_df.join(status_metrics_df, silver_df.unique_id == status_metrics_df.linked_unique_id, "left").drop("linked_unique_id")

        for field_name in ["specialties", "procedure", "equipment", "capability"]:
            field_df = (
                verified_claims_df.filter((F.col("verification_status") == "verified") & (F.col("field_name") == field_name))
                .groupBy("linked_unique_id")
                .agg(F.array_sort(F.collect_set("field_value")).alias(f"_verified_{field_name}_claims"))
            )
            silver_df = silver_df.join(field_df, silver_df.unique_id == field_df.linked_unique_id, "left").drop("linked_unique_id")
            silver_df = silver_df.withColumn(
                field_name,
                F.array_distinct(
                    F.concat(
                        F.coalesce(F.col(field_name), empty_string_array()),
                        F.coalesce(F.col(f"_verified_{field_name}_claims"), empty_string_array()),
                    )
                ),
            )
    else:
        silver_df = (
            silver_df.withColumn("_verified_claim_count", F.lit(0))
            .withColumn("_weak_claim_count", F.lit(0))
            .withColumn("_unsupported_claim_count", F.lit(0))
            .withColumn("_contradicted_claim_count", F.lit(0))
        )

    full_text = F.concat_ws(
        "\n",
        F.coalesce("name", F.lit("")),
        F.coalesce("description", F.lit("")),
        F.coalesce("organizationDescription", F.lit("")),
        F.concat_ws("; ", F.coalesce("specialties", F.array().cast("array<string>"))),
        F.concat_ws("; ", F.coalesce("procedure", F.array().cast("array<string>"))),
        F.concat_ws("; ", F.coalesce("equipment", F.array().cast("array<string>"))),
        F.concat_ws("; ", F.coalesce("capability", F.array().cast("array<string>"))),
    )

    suspicious_flag = F.lower(full_text).rlike(suspicious_regex) | (F.col("_contradicted_claim_count") > 0) | (F.col("_unsupported_claim_count") >= 3)

    contact_score = (
        F.when(F.length(F.coalesce("officialWebsite", F.lit(""))) > 0, 10).otherwise(0)
        + F.when(F.length(F.coalesce("email", F.lit(""))) > 0, 8).otherwise(0)
        + F.when(F.size(F.coalesce("phone_numbers", F.array().cast("array<string>"))) > 0, 8).otherwise(0)
    )
    specialty_score = F.least(F.size(F.coalesce("specialties", F.array().cast("array<string>"))) * 4, F.lit(20))
    procedure_score = F.least(F.size(F.coalesce("procedure", F.array().cast("array<string>"))) * 2, F.lit(15))
    equipment_score = F.least(F.size(F.coalesce("equipment", F.array().cast("array<string>"))) * 3, F.lit(20))
    capability_score = F.least(F.size(F.coalesce("capability", F.array().cast("array<string>"))) * 3, F.lit(20))
    metadata_score = (
        F.when(F.col("numberDoctors").isNotNull(), 5).otherwise(0)
        + F.when(F.col("capacity").isNotNull(), 5).otherwise(0)
        + F.when(F.col("latitude").isNotNull() & F.col("longitude").isNotNull(), 4).otherwise(0)
    )

    evidence_bonus = F.least(F.coalesce(F.col("_verified_claim_count"), F.lit(0)).cast("double") * 1.5, F.lit(8.0))
    evidence_penalty = F.least(
        (F.coalesce(F.col("_unsupported_claim_count"), F.lit(0)).cast("double") * 1.25)
        + (F.coalesce(F.col("_contradicted_claim_count"), F.lit(0)).cast("double") * 4.0),
        F.lit(12.0),
    )

    readiness_score = F.greatest(
        F.lit(0),
        F.least(
            F.lit(100),
            contact_score
            + specialty_score
            + procedure_score
            + equipment_score
            + capability_score
            + metadata_score
            + evidence_bonus
            - evidence_penalty
            - F.when(suspicious_flag, 20).otherwise(0),
        ),
    )

    risk_level = (
        F.when(suspicious_flag | (readiness_score < 30), F.lit("critical"))
        .when(readiness_score < 50, F.lit("moderate"))
        .otherwise(F.lit("stable"))
    )

    gold_df = (
        silver_df.withColumn("full_text", full_text)
        .withColumn("_suspicious_flag", suspicious_flag)
        .withColumn("suspicious_capability_flag", suspicious_flag)
        .withColumn("verified_claim_count", F.coalesce(F.col("_verified_claim_count"), F.lit(0)))
        .withColumn("weak_claim_count", F.coalesce(F.col("_weak_claim_count"), F.lit(0)))
        .withColumn("unsupported_claim_count", F.coalesce(F.col("_unsupported_claim_count"), F.lit(0)))
        .withColumn("contradicted_claim_count", F.coalesce(F.col("_contradicted_claim_count"), F.lit(0)))
        .withColumn("readiness_score", readiness_score.cast("double"))
        .withColumn("risk_level", risk_level)
    )

    gold_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(GOLD_FACILITIES)

    region_base = (
        gold_df.filter(F.col("address_stateOrRegion").isNotNull())
        .withColumn("region_key", normalize_region_udf(F.col("address_stateOrRegion")))
        .groupBy("region_key")
        .agg(
            F.count("*").alias("facility_count"),
            F.avg("readiness_score").alias("avg_score"),
            F.sum(F.when(F.col("risk_level") == "critical", 1).otherwise(0)).alias("critical_count"),
            F.sum(F.when(F.col("_suspicious_flag"), 1).otherwise(0)).alias("suspicious_count"),
            F.avg("latitude").alias("facility_centroid_lat"),
            F.avg("longitude").alias("facility_centroid_lng"),
        )
        .withColumn("critical_ratio", F.col("critical_count") / F.col("facility_count"))
        .withColumn("suspicious_ratio", F.col("suspicious_count") / F.col("facility_count"))
    )

    specialty_coverage = (
        gold_df.filter(F.col("address_stateOrRegion").isNotNull())
        .withColumn("region_key", normalize_region_udf(F.col("address_stateOrRegion")))
        .withColumn("specialty", F.explode_outer("specialties"))
        .groupBy("region_key")
        .agg(F.countDistinct("specialty").alias("specialty_coverage_count"))
    )

    region_df = region_base.join(specialty_coverage, on="region_key", how="left").fillna({"specialty_coverage_count": 0})

    if table_exists(REGION_BOUNDARIES_TABLE):
        region_boundaries_df = spark.table(REGION_BOUNDARIES_TABLE).select(
            F.col("region").alias("region_key"),
            "region_name",
            "shape_iso",
            "geometry_json",
            F.col("centroid_lat").alias("geo_centroid_lat"),
            F.col("centroid_lng").alias("geo_centroid_lng"),
        )
        region_df = region_df.join(region_boundaries_df, on="region_key", how="left")
    else:
        region_df = (
            region_df.withColumn("region_name", official_region_udf(F.col("region_key")))
            .withColumn("shape_iso", F.lit(None).cast("string"))
            .withColumn("geometry_json", F.lit(None).cast("string"))
            .withColumn("geo_centroid_lat", F.lit(None).cast("double"))
            .withColumn("geo_centroid_lng", F.lit(None).cast("double"))
        )

    region_df = (
        region_df.withColumn("centroid_lat", F.coalesce(F.col("geo_centroid_lat"), F.col("facility_centroid_lat")))
        .withColumn("centroid_lng", F.coalesce(F.col("geo_centroid_lng"), F.col("facility_centroid_lng")))
        .withColumn(
            "centroid_source",
            F.when(F.col("geo_centroid_lat").isNotNull() & F.col("geo_centroid_lng").isNotNull(), F.lit("geojson")).otherwise(F.lit("facilities")),
        )
        .withColumn(
            "desert_index",
            F.least(
                F.lit(100),
                F.when(F.col("facility_count") < 3, 35).when(F.col("facility_count") < 6, 20).otherwise(0)
                + F.when(F.col("avg_score") < 25, 35).when(F.col("avg_score") < 40, 20).when(F.col("avg_score") < 55, 10).otherwise(0)
                + F.when(F.col("critical_ratio") >= 0.5, 20).when(F.col("critical_ratio") >= 0.3, 10).otherwise(0)
                + F.when(F.col("suspicious_ratio") >= 0.4, 15).when(F.col("suspicious_ratio") >= 0.2, 8).otherwise(0)
                + F.when(F.col("specialty_coverage_count") < 3, 15).when(F.col("specialty_coverage_count") < 6, 8).otherwise(0),
            ),
        )
        .withColumn("is_medical_desert", F.col("desert_index") >= 45)
    )

    region_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(GOLD_REGION_DEBUG)

    deserts_df = region_df.select(
        F.coalesce(F.col("region_name"), official_region_udf(F.col("region_key")), F.col("region_key")).alias("region"),
        "region_key",
        "shape_iso",
        "geometry_json",
        "facility_count",
        F.round("avg_score", 2).alias("avg_score"),
        "critical_count",
        "centroid_lat",
        "centroid_lng",
        "centroid_source",
        "is_medical_desert",
    )
    deserts_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(GOLD_DESERTS)

    mlflow.log_metric("gold_facility_count", gold_df.count())
    mlflow.log_metric("medical_desert_count", deserts_df.filter(F.col("is_medical_desert")).count())
    mlflow.log_metric("geojson_region_count", region_df.filter(F.col("centroid_source") == "geojson").count())
    print({"gold_facilities": GOLD_FACILITIES, "gold_deserts": GOLD_DESERTS})
