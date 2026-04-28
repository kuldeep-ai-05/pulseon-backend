# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 02c: IDP extraction
# MAGIC Chunks raw documents and uses a Databricks serving endpoint to extract facilities, NGOs, organizations, and capability facts with evidence links.

# COMMAND ----------
# MAGIC %pip install -U "typing_extensions>=4.14.0" databricks-langchain "mlflow[databricks]>=3.1.0" pandas requests

# COMMAND ----------
import typing_extensions

if not hasattr(typing_extensions, "Sentinel"):
    dbutils.library.restartPython()

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import json
import re

import mlflow
from pyspark.sql import Row
from pyspark.sql import Window
from pyspark.sql import functions as F
from pyspark.sql import types as T

try:
    from databricks_langchain import ChatDatabricks
except ModuleNotFoundError as exc:
    raise ModuleNotFoundError(
        "The Databricks LangChain SDK is not available in this notebook session. "
        "Let the %pip cell finish, then rerun this notebook once if your runtime requires a Python restart."
    ) from exc

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("llm_endpoint", "databricks-meta-llama-3-1-8b-instruct")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")
dbutils.widgets.text("max_document_count", "200")
dbutils.widgets.text("max_chunks_per_document", "12")
dbutils.widgets.text("chunk_size", "1600")
dbutils.widgets.text("chunk_overlap", "250")
dbutils.widgets.text("min_chunk_chars", "220")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
MAX_DOCUMENT_COUNT = int(dbutils.widgets.get("max_document_count") or "200")
MAX_CHUNKS_PER_DOCUMENT = int(dbutils.widgets.get("max_chunks_per_document") or "12")
CHUNK_SIZE = int(dbutils.widgets.get("chunk_size") or "1600")
CHUNK_OVERLAP = int(dbutils.widgets.get("chunk_overlap") or "250")
MIN_CHUNK_CHARS = int(dbutils.widgets.get("min_chunk_chars") or "220")

BRONZE_DOCS_TABLE = f"{CATALOG}.{SCHEMA}.bronze_documents_raw"
SILVER_FACILITIES = f"{CATALOG}.{SCHEMA}.silver_facilities"
CHUNK_TABLE = f"{CATALOG}.{SCHEMA}.silver_document_chunks"
ENTITY_TABLE = f"{CATALOG}.{SCHEMA}.silver_extracted_entities"
CLAIM_TABLE = f"{CATALOG}.{SCHEMA}.silver_extracted_claims"

chunk_schema = T.StructType(
    [
        T.StructField("chunk_id", T.StringType(), True),
        T.StructField("document_id", T.StringType(), True),
        T.StructField("chunk_index", T.IntegerType(), True),
        T.StructField("chunk_text", T.StringType(), True),
        T.StructField("page_number", T.IntegerType(), True),
        T.StructField("section_label", T.StringType(), True),
        T.StructField("source_path", T.StringType(), True),
        T.StructField("source_extension", T.StringType(), True),
        T.StructField("chunk_sha1", T.StringType(), True),
        T.StructField("created_at", T.TimestampType(), True),
    ]
)

entity_schema = T.StructType(
    [
        T.StructField("entity_id", T.StringType(), True),
        T.StructField("linked_unique_id", T.StringType(), True),
        T.StructField("document_id", T.StringType(), True),
        T.StructField("chunk_id", T.StringType(), True),
        T.StructField("entity_type", T.StringType(), True),
        T.StructField("canonical_name", T.StringType(), True),
        T.StructField("normalized_region", T.StringType(), True),
        T.StructField("normalized_city", T.StringType(), True),
        T.StructField("payload_json", T.StringType(), True),
        T.StructField("confidence_score", T.DoubleType(), True),
        T.StructField("extraction_method", T.StringType(), True),
        T.StructField("source_path", T.StringType(), True),
        T.StructField("created_at", T.TimestampType(), True),
    ]
)

claim_schema = T.StructType(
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
        T.StructField("extraction_method", T.StringType(), True),
        T.StructField("confidence_score", T.DoubleType(), True),
        T.StructField("created_at", T.TimestampType(), True),
    ]
)


def table_exists(table_name):
    try:
        spark.table(table_name).limit(1).count()
        return True
    except Exception:
        return False


def normalize_key(value):
    text = safe_text(value).lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_list(value):
    if value is None:
        return []
    if isinstance(value, list):
        raw_items = value
    else:
        raw_items = parse_array_literal(value)
    deduped = []
    seen = set()
    for item in raw_items:
        text = safe_text(item)
        if not text:
            continue
        key = normalize_key(text)
        if not key or key in seen:
            continue
        seen.add(key)
        deduped.append(text)
    return deduped


def first_non_empty(*values):
    for value in values:
        text = safe_text(value)
        if text:
            return text
    return ""


def section_label_for(chunk_text_value):
    text = safe_text(chunk_text_value)
    if not text:
        return None
    first_line = text.splitlines()[0].strip()
    first_line = re.sub(r"\s+", " ", first_line)
    return first_line[:120] if first_line else text[:120]


def json_only(raw_text):
    text = safe_text(raw_text)
    if not text:
        return {}
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?", "", text).strip()
        text = re.sub(r"```$", "", text).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return {}
    try:
        return json.loads(text[start : end + 1])
    except Exception:
        return {}


def coerce_confidence(value, default=0.55):
    try:
        numeric = float(value)
        if numeric < 0:
            return 0.0
        if numeric > 1:
            return 1.0
        return numeric
    except Exception:
        return default


def build_facility_lookup():
    if not table_exists(SILVER_FACILITIES):
        return {}, {}, {}

    pdf = (
        spark.table(SILVER_FACILITIES)
        .select("unique_id", "name", "address_city", "address_stateOrRegion")
        .dropna(subset=["unique_id", "name"])
        .toPandas()
    )

    by_name_region = {}
    by_name_city = {}
    by_name_only = {}

    for record in pdf.to_dict(orient="records"):
        unique_id = safe_text(record.get("unique_id"))
        name_key = normalize_key(record.get("name"))
        region_key = normalize_key(record.get("address_stateOrRegion"))
        city_key = normalize_key(record.get("address_city"))

        if name_key and region_key:
            by_name_region.setdefault((name_key, region_key), unique_id)
        if name_key and city_key:
            by_name_city.setdefault((name_key, city_key), unique_id)
        if name_key:
            by_name_only.setdefault(name_key, set()).add(unique_id)

    by_name_only = {
        key: next(iter(values))
        for key, values in by_name_only.items()
        if len(values) == 1
    }
    return by_name_region, by_name_city, by_name_only


def match_unique_id(entity_payload, by_name_region, by_name_city, by_name_only):
    name_key = normalize_key(entity_payload.get("name"))
    region_key = normalize_key(entity_payload.get("address_stateOrRegion"))
    city_key = normalize_key(entity_payload.get("address_city"))

    if name_key and region_key and (name_key, region_key) in by_name_region:
        return by_name_region[(name_key, region_key)]
    if name_key and city_key and (name_key, city_key) in by_name_city:
        return by_name_city[(name_key, city_key)]
    if name_key and name_key in by_name_only:
        return by_name_only[name_key]
    return None


def extractor_prompt(source_path, chunk_text_value):
    return f"""
You are Pulseon's Databricks IDP extractor.
Extract only facts explicitly supported by the source text.
Do not infer unavailable values.
Return JSON only.

Allowed entity_type values:
- facility
- ngo
- other_organization

For each entity, include these keys:
- entity_type
- name
- description
- organizationDescription
- address_line1
- address_city
- address_stateOrRegion
- address_country
- source_url
- officialWebsite
- email
- phone_numbers
- specialties
- procedure
- equipment
- capability
- ngo_focus_areas
- service_regions
- partner_facilities
- confidence_score

Rules:
- Arrays must always be arrays of strings.
- Scalar missing values must be empty strings.
- If there are no supported entities, return {{"entities":[]}}.
- Keep extracted strings concise and grounded in the text.

Source path:
{source_path}

Chunk text:
{chunk_text_value}
""".strip()


def extract_entities_from_chunk(llm, source_path, chunk_text_value):
    response = llm.invoke(extractor_prompt(source_path, chunk_text_value))
    payload = json_only(getattr(response, "content", response))
    entities = payload.get("entities") if isinstance(payload, dict) else []
    return entities if isinstance(entities, list) else []


mlflow.set_experiment(f"{EXPERIMENT_ROOT}/idp/extract")

with mlflow.start_run(run_name="idp_extract"):
    raw_docs_df = (
        spark.table(BRONZE_DOCS_TABLE)
        .filter(F.col("raw_text").isNotNull())
        .filter(F.length("raw_text") > 0)
        .filter(F.col("extraction_status").isin("extracted", "extracted_with_fallback", "no_text_extracted"))
        .orderBy(F.col("ingested_at").desc_nulls_last())
    )

    if MAX_DOCUMENT_COUNT > 0:
        raw_docs_df = raw_docs_df.limit(MAX_DOCUMENT_COUNT)

    source_docs = raw_docs_df.collect()
    if not source_docs:
        raise RuntimeError(f"No extractable documents found in {BRONZE_DOCS_TABLE}.")

    chunk_rows = []
    for document in source_docs:
        chunks = chunk_text(document["raw_text"], chunk_size=CHUNK_SIZE, chunk_overlap=CHUNK_OVERLAP)
        for idx, chunk in enumerate(chunks[:MAX_CHUNKS_PER_DOCUMENT]):
            text = safe_text(chunk)
            if len(text) < MIN_CHUNK_CHARS:
                continue
            chunk_rows.append(
                Row(
                    chunk_id=stable_chunk_id(document["document_id"], idx, text),
                    document_id=document["document_id"],
                    chunk_index=idx,
                    chunk_text=text,
                    page_number=None,
                    section_label=section_label_for(text),
                    source_path=document["source_path"],
                    source_extension=document["source_extension"],
                    chunk_sha1=stable_chunk_id("chunk_sha1", document["document_id"], idx, text),
                    created_at=None,
                )
            )

    if not chunk_rows:
        raise RuntimeError("Chunk generation produced zero usable text chunks. Lower min_chunk_chars or inspect the bronze documents.")

    chunk_df = spark.createDataFrame(chunk_rows, schema=chunk_schema).withColumn("created_at", F.current_timestamp())
    chunk_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(CHUNK_TABLE)

    by_name_region, by_name_city, by_name_only = build_facility_lookup()
    llm = ChatDatabricks(endpoint=LLM_ENDPOINT, temperature=0.0, max_tokens=1400)

    extraction_method = f"databricks_endpoint:{LLM_ENDPOINT}"
    entity_rows = []
    claim_rows = []
    parse_or_model_failures = 0

    extracted_chunks = spark.table(CHUNK_TABLE).orderBy("document_id", "chunk_index").collect()
    for chunk in extracted_chunks:
        try:
            entities = extract_entities_from_chunk(llm, chunk["source_path"], chunk["chunk_text"])
        except Exception as exc:
            parse_or_model_failures += 1
            entities = []
            print(f"Extractor failed for chunk {chunk['chunk_id']}: {exc}")

        for entity in entities:
            if not isinstance(entity, dict):
                continue

            entity_type = first_non_empty(entity.get("entity_type"), "other_organization").lower()
            if entity_type not in {"facility", "ngo", "other_organization"}:
                entity_type = "other_organization"

            canonical_name = first_non_empty(entity.get("name"))
            if not canonical_name:
                continue

            normalized_region = normalize_region_name(entity.get("address_stateOrRegion"))
            normalized_city = first_non_empty(entity.get("address_city")).title()

            normalized_payload = {
                "entity_type": entity_type,
                "name": canonical_name,
                "description": first_non_empty(entity.get("description")),
                "organizationDescription": first_non_empty(entity.get("organizationDescription")),
                "address_line1": first_non_empty(entity.get("address_line1")),
                "address_city": normalized_city,
                "address_stateOrRegion": first_non_empty(normalized_region),
                "address_country": first_non_empty(entity.get("address_country"), "Ghana"),
                "source_url": first_non_empty(entity.get("source_url")),
                "officialWebsite": first_non_empty(entity.get("officialWebsite")),
                "email": first_non_empty(entity.get("email")),
                "phone_numbers": normalize_list(entity.get("phone_numbers")),
                "specialties": normalize_list(entity.get("specialties")),
                "procedure": normalize_list(entity.get("procedure")),
                "equipment": normalize_list(entity.get("equipment")),
                "capability": normalize_list(entity.get("capability")),
                "ngo_focus_areas": normalize_list(entity.get("ngo_focus_areas")),
                "service_regions": normalize_list(entity.get("service_regions")),
                "partner_facilities": normalize_list(entity.get("partner_facilities")),
            }

            linked_unique_id = match_unique_id(normalized_payload, by_name_region, by_name_city, by_name_only)
            entity_id = stable_chunk_id(
                "entity",
                chunk["document_id"],
                canonical_name,
                entity_type,
                normalized_payload.get("address_stateOrRegion"),
                normalized_payload.get("address_city"),
            )
            confidence_score = coerce_confidence(entity.get("confidence_score"))

            entity_rows.append(
                Row(
                    entity_id=entity_id,
                    linked_unique_id=linked_unique_id,
                    document_id=chunk["document_id"],
                    chunk_id=chunk["chunk_id"],
                    entity_type=entity_type,
                    canonical_name=canonical_name,
                    normalized_region=first_non_empty(normalized_payload.get("address_stateOrRegion")),
                    normalized_city=first_non_empty(normalized_payload.get("address_city")),
                    payload_json=json.dumps(normalized_payload, ensure_ascii=False),
                    confidence_score=confidence_score,
                    extraction_method=extraction_method,
                    source_path=chunk["source_path"],
                    created_at=None,
                )
            )

            claim_specs = [
                ("specialties", "array"),
                ("procedure", "array"),
                ("equipment", "array"),
                ("capability", "array"),
                ("phone_numbers", "array"),
                ("ngo_focus_areas", "array"),
                ("service_regions", "array"),
                ("partner_facilities", "array"),
                ("description", "string"),
                ("organizationDescription", "string"),
                ("address_line1", "string"),
                ("address_city", "string"),
                ("address_stateOrRegion", "string"),
                ("address_country", "string"),
                ("source_url", "string"),
                ("officialWebsite", "string"),
                ("email", "string"),
            ]

            for field_name, value_type in claim_specs:
                value = normalized_payload.get(field_name)
                values = normalize_list(value) if value_type == "array" else [first_non_empty(value)] if first_non_empty(value) else []
                for item in values:
                    evidence_id = stable_chunk_id("evidence", chunk["chunk_id"], field_name, item)
                    claim_rows.append(
                        Row(
                            claim_id=stable_chunk_id("claim", entity_id, field_name, item, chunk["chunk_id"]),
                            entity_id=entity_id,
                            linked_unique_id=linked_unique_id,
                            document_id=chunk["document_id"],
                            chunk_id=chunk["chunk_id"],
                            field_name=field_name,
                            field_value=item,
                            value_type=value_type,
                            evidence_id=evidence_id,
                            evidence_snippet=chunk["chunk_text"][:1500],
                            page_number=chunk["page_number"],
                            source_path=chunk["source_path"],
                            extraction_method=extraction_method,
                            confidence_score=confidence_score,
                            created_at=None,
                        )
                    )

    if entity_rows:
        entities_df = spark.createDataFrame(entity_rows, schema=entity_schema).withColumn("created_at", F.current_timestamp())
        entity_window = Window.partitionBy("entity_id").orderBy(
            F.col("confidence_score").desc_nulls_last(),
            F.col("created_at").desc_nulls_last(),
        )
        entities_df = (
            entities_df.withColumn("_row_num", F.row_number().over(entity_window))
            .filter(F.col("_row_num") == 1)
            .drop("_row_num")
        )
    else:
        entities_df = spark.createDataFrame([], schema=entity_schema)

    if claim_rows:
        claims_df = spark.createDataFrame(claim_rows, schema=claim_schema).withColumn("created_at", F.current_timestamp())
        claim_window = Window.partitionBy("claim_id").orderBy(
            F.col("confidence_score").desc_nulls_last(),
            F.col("created_at").desc_nulls_last(),
        )
        claims_df = (
            claims_df.withColumn("_row_num", F.row_number().over(claim_window))
            .filter(F.col("_row_num") == 1)
            .drop("_row_num")
        )
    else:
        claims_df = spark.createDataFrame([], schema=claim_schema)

    entities_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(ENTITY_TABLE)
    claims_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(CLAIM_TABLE)

    mlflow.log_param("llm_endpoint", LLM_ENDPOINT)
    mlflow.log_metric("document_count", len(source_docs))
    mlflow.log_metric("chunk_count", chunk_df.count())
    mlflow.log_metric("entity_count", entities_df.count())
    mlflow.log_metric("claim_count", claims_df.count())
    mlflow.log_metric("extract_failures", parse_or_model_failures)

    print(
        json.dumps(
            {
                "chunk_table": CHUNK_TABLE,
                "entity_table": ENTITY_TABLE,
                "claim_table": CLAIM_TABLE,
                "document_count": len(source_docs),
                "chunk_count": chunk_df.count(),
                "entity_count": entities_df.count(),
                "claim_count": claims_df.count(),
                "extract_failures": parse_or_model_failures,
            },
            indent=2,
        )
    )
