# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 02d: Claim verification
# MAGIC Verifies extracted claims using repeated document evidence and structured facility records before they are used downstream.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import json
import re

import mlflow
from pyspark.sql import Window
from pyspark.sql import functions as F
from pyspark.sql import types as T

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

SILVER_FACILITIES = f"{CATALOG}.{SCHEMA}.silver_facilities"
CLAIM_TABLE = f"{CATALOG}.{SCHEMA}.silver_extracted_claims"
VERIFIED_TABLE = f"{CATALOG}.{SCHEMA}.silver_verified_claims"

verified_schema = T.StructType(
    [
        T.StructField("claim_id", T.StringType(), True),
        T.StructField("entity_id", T.StringType(), True),
        T.StructField("linked_unique_id", T.StringType(), True),
        T.StructField("document_id", T.StringType(), True),
        T.StructField("chunk_id", T.StringType(), True),
        T.StructField("field_name", T.StringType(), True),
        T.StructField("field_value", T.StringType(), True),
        T.StructField("value_type", T.StringType(), True),
        T.StructField("evidence_id", T.StringType(), True),
        T.StructField("evidence_snippet", T.StringType(), True),
        T.StructField("page_number", T.IntegerType(), True),
        T.StructField("source_path", T.StringType(), True),
        T.StructField("verification_status", T.StringType(), True),
        T.StructField("verification_score", T.DoubleType(), True),
        T.StructField("verification_notes", T.StringType(), True),
        T.StructField("supporting_evidence_json", T.StringType(), True),
        T.StructField("contradicting_evidence_json", T.StringType(), True),
        T.StructField("usable_in_gold", T.BooleanType(), True),
        T.StructField("verified_at", T.TimestampType(), True),
    ]
)


def table_exists(table_name):
    try:
        spark.table(table_name).limit(1).count()
        return True
    except Exception:
        return False


def normalized_text_expr(column_name):
    return F.regexp_replace(F.lower(F.trim(F.coalesce(F.col(column_name).cast("string"), F.lit("")))), r"\s+", " ")


def empty_array():
    return F.array().cast("array<string>")


negation_schema = T.BooleanType()


@F.udf(negation_schema)
def negation_hit(snippet, value):
    text = safe_text(snippet).lower()
    needle = safe_text(value).lower()
    if not text or not needle:
        return False
    patterns = [
        rf"(no|not|without|lacks|does not offer|doesn't offer|unavailable).{{0,50}}{re.escape(needle)}",
        rf"{re.escape(needle)}.{{0,50}}(not available|unavailable|not offered|lacking)",
    ]
    return any(re.search(pattern, text) for pattern in patterns)


mlflow.set_experiment(f"{EXPERIMENT_ROOT}/idp/verify_claims")

with mlflow.start_run(run_name="verify_claims"):
    if not table_exists(CLAIM_TABLE):
        raise RuntimeError(f"{CLAIM_TABLE} does not exist yet. Run the IDP extraction notebook first.")

    claims_df = spark.table(CLAIM_TABLE)
    if claims_df.limit(1).count() == 0:
        spark.createDataFrame([], schema=verified_schema).write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(VERIFIED_TABLE)
        print(json.dumps({"verified_table": VERIFIED_TABLE, "claim_count": 0}, indent=2))
    else:
        claims_df = (
            claims_df.withColumn("normalized_value", normalized_text_expr("field_value"))
            .withColumn("group_key", F.coalesce(F.col("linked_unique_id"), F.col("entity_id")))
            .withColumn("negation_hit", negation_hit(F.col("evidence_snippet"), F.col("field_value")))
        )

        support_df = claims_df.groupBy("group_key", "field_name", "normalized_value").agg(
            F.countDistinct("evidence_id").alias("supporting_evidence_count"),
            F.collect_set(
                F.to_json(
                    F.struct(
                        "evidence_id",
                        "source_path",
                        "page_number",
                        "chunk_id",
                    )
                )
            ).alias("supporting_evidence_json_rows"),
        )

        claims_df = claims_df.join(support_df, on=["group_key", "field_name", "normalized_value"], how="left")

        if table_exists(SILVER_FACILITIES):
            facilities_df = spark.table(SILVER_FACILITIES)
            for field_name in ["specialties", "procedure", "equipment", "capability"]:
                if field_name not in facilities_df.columns:
                    facilities_df = facilities_df.withColumn(field_name, empty_array())
            for field_name in ["officialWebsite", "email", "address_line1", "address_city", "address_stateOrRegion", "address_country"]:
                if field_name not in facilities_df.columns:
                    facilities_df = facilities_df.withColumn(field_name, F.lit(None).cast("string"))

            facilities_df = (
                facilities_df.select(
                    "unique_id",
                    F.transform(F.coalesce(F.col("specialties"), empty_array()), lambda x: F.lower(F.trim(x))).alias("_specialties_norm"),
                    F.transform(F.coalesce(F.col("procedure"), empty_array()), lambda x: F.lower(F.trim(x))).alias("_procedure_norm"),
                    F.transform(F.coalesce(F.col("equipment"), empty_array()), lambda x: F.lower(F.trim(x))).alias("_equipment_norm"),
                    F.transform(F.coalesce(F.col("capability"), empty_array()), lambda x: F.lower(F.trim(x))).alias("_capability_norm"),
                    normalized_text_expr("officialWebsite").alias("_officialWebsite_norm"),
                    normalized_text_expr("email").alias("_email_norm"),
                    normalized_text_expr("address_line1").alias("_address_line1_norm"),
                    normalized_text_expr("address_city").alias("_address_city_norm"),
                    normalized_text_expr("address_stateOrRegion").alias("_address_stateOrRegion_norm"),
                    normalized_text_expr("address_country").alias("_address_country_norm"),
                )
            )

            claims_df = claims_df.join(facilities_df, claims_df.linked_unique_id == facilities_df.unique_id, "left")
            structured_match = (
                F.when(F.col("field_name") == "specialties", F.array_contains(F.coalesce(F.col("_specialties_norm"), empty_array()), F.col("normalized_value")))
                .when(F.col("field_name") == "procedure", F.array_contains(F.coalesce(F.col("_procedure_norm"), empty_array()), F.col("normalized_value")))
                .when(F.col("field_name") == "equipment", F.array_contains(F.coalesce(F.col("_equipment_norm"), empty_array()), F.col("normalized_value")))
                .when(F.col("field_name") == "capability", F.array_contains(F.coalesce(F.col("_capability_norm"), empty_array()), F.col("normalized_value")))
                .when(F.col("field_name") == "officialWebsite", F.col("_officialWebsite_norm") == F.col("normalized_value"))
                .when(F.col("field_name") == "email", F.col("_email_norm") == F.col("normalized_value"))
                .when(F.col("field_name") == "address_line1", F.col("_address_line1_norm") == F.col("normalized_value"))
                .when(F.col("field_name") == "address_city", F.col("_address_city_norm") == F.col("normalized_value"))
                .when(F.col("field_name") == "address_stateOrRegion", F.col("_address_stateOrRegion_norm") == F.col("normalized_value"))
                .when(F.col("field_name") == "address_country", F.col("_address_country_norm") == F.col("normalized_value"))
                .otherwise(F.lit(False))
            )
            claims_df = claims_df.withColumn("structured_match", F.coalesce(structured_match, F.lit(False)))
        else:
            claims_df = claims_df.withColumn("structured_match", F.lit(False))

        claims_df = claims_df.withColumn(
            "verification_status",
            F.when(F.col("negation_hit"), F.lit("contradicted"))
            .when(F.col("structured_match") | (F.col("supporting_evidence_count") >= 2), F.lit("verified"))
            .when(
                (F.length(F.coalesce(F.col("field_value"), F.lit(""))) < 2)
                | (F.length(F.coalesce(F.col("evidence_snippet"), F.lit(""))) < 20),
                F.lit("unsupported"),
            )
            .otherwise(F.lit("weakly_supported")),
        )

        claims_df = claims_df.withColumn(
            "verification_score",
            F.when(F.col("verification_status") == "verified", F.when(F.col("structured_match"), F.lit(0.95)).otherwise(F.lit(0.85)))
            .when(F.col("verification_status") == "weakly_supported", F.lit(0.6))
            .when(F.col("verification_status") == "unsupported", F.lit(0.2))
            .otherwise(F.lit(0.05)),
        )

        claims_df = claims_df.withColumn(
            "verification_notes",
            F.when(F.col("verification_status") == "verified", F.when(F.col("structured_match"), F.lit("Matched the structured facility record.")).otherwise(F.lit("Supported by multiple document evidence snippets.")))
            .when(F.col("verification_status") == "weakly_supported", F.lit("Only one supporting document snippet was available."))
            .when(F.col("verification_status") == "unsupported", F.lit("The extracted value lacked enough evidence to trust it downstream."))
            .otherwise(F.lit("A negation pattern near the claim suggests contradiction or unavailability.")),
        )

        claims_df = claims_df.withColumn(
            "contradicting_evidence_json",
            F.when(
                F.col("verification_status") == "contradicted",
                F.to_json(F.array(F.struct("evidence_id", "source_path", "page_number", "chunk_id"))),
            ).otherwise(F.lit("[]")),
        )

        verified_df = claims_df.select(
            "claim_id",
            "entity_id",
            "linked_unique_id",
            "document_id",
            "chunk_id",
            "field_name",
            "field_value",
            "value_type",
            "evidence_id",
            "evidence_snippet",
            "page_number",
            "source_path",
            "verification_status",
            "verification_score",
            "verification_notes",
            F.to_json(F.coalesce(F.col("supporting_evidence_json_rows"), F.array())).alias("supporting_evidence_json"),
            "contradicting_evidence_json",
            F.col("verification_status").isin("verified").alias("usable_in_gold"),
            F.current_timestamp().alias("verified_at"),
        )

        dedupe_window = Window.partitionBy("claim_id").orderBy(
            F.col("verification_score").desc_nulls_last(),
            F.col("verified_at").desc_nulls_last(),
        )
        verified_df = (
            verified_df.withColumn("_row_num", F.row_number().over(dedupe_window))
            .filter(F.col("_row_num") == 1)
            .drop("_row_num")
        )

        verified_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(VERIFIED_TABLE)

        status_counts = {
            row["verification_status"]: row["count"]
            for row in verified_df.groupBy("verification_status").count().collect()
        }

        mlflow.log_metric("claim_count", claims_df.count())
        mlflow.log_metric("verified_claim_count", verified_df.filter(F.col("verification_status") == "verified").count())
        mlflow.log_metric("weak_claim_count", verified_df.filter(F.col("verification_status") == "weakly_supported").count())
        mlflow.log_metric("unsupported_claim_count", verified_df.filter(F.col("verification_status") == "unsupported").count())
        mlflow.log_metric("contradicted_claim_count", verified_df.filter(F.col("verification_status") == "contradicted").count())
        mlflow.log_dict(status_counts, "verification_status_counts.json")

        print(
            json.dumps(
                {
                    "verified_table": VERIFIED_TABLE,
                    "claim_count": claims_df.count(),
                    "status_counts": status_counts,
                },
                indent=2,
            )
        )
