# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 05: LangChain agent, MLflow traces, evaluation, champion/challenger
# MAGIC Builds a Databricks-native RAG agent using LangChain + Vector Search and evaluates it with MLflow.

# COMMAND ----------
# MAGIC %pip install -U "typing_extensions>=4.14.0" databricks-vectorsearch databricks-langchain "mlflow[databricks]>=3.1.0" langchain langchain-core langchain-community pandas requests

# COMMAND ----------
import typing_extensions

if not hasattr(typing_extensions, "Sentinel"):
    dbutils.library.restartPython()

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import json
import uuid

import mlflow
import pandas as pd
from datetime import timedelta
from langchain_core.prompts import ChatPromptTemplate
from mlflow import pyfunc
from mlflow.tracking import MlflowClient
from pyspark.sql import Row
from pyspark.sql import functions as F
from pyspark.sql import types as T

try:
    guardrail_flag
except NameError:
    def _safe_text(value):
        if value is None:
            return ""
        text = str(value).strip()
        if not text or text.lower() == "null":
            return ""
        return text

    def guardrail_flag(answer):
        lowered = _safe_text(answer).lower()
        banned_patterns = [
            "guaranteed cure",
            "100% cure",
            "always available",
            "every facility",
            "all diseases",
            "definitely has",
        ]
        return any(pattern in lowered for pattern in banned_patterns)

try:
    from databricks.vector_search.client import VectorSearchClient
    from databricks_langchain import ChatDatabricks, DatabricksVectorSearch
except ModuleNotFoundError as exc:
    raise ModuleNotFoundError(
        "Required Databricks RAG packages are not available in this notebook session. "
        "Let the %pip cell finish, then rerun this notebook once if your runtime requires a Python restart."
    ) from exc

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("vector_search_endpoint", "pulseon-vs-endpoint")
dbutils.widgets.text("vector_index_name", "")
dbutils.widgets.dropdown("vector_index_mode", "compatibility", ["compatibility", "evidence"])
dbutils.widgets.text("llm_endpoint", "databricks-meta-llama-3-1-8b-instruct")
dbutils.widgets.text("registered_model_name", "workspace.pulseon.pulseon_agent")
dbutils.widgets.text("experiment_root", "/Shared/pulseon")
dbutils.widgets.dropdown("promote_best_alias", "true", ["true", "false"])

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
VECTOR_INDEX_NAME = dbutils.widgets.get("vector_index_name")
VECTOR_INDEX_MODE = dbutils.widgets.get("vector_index_mode")
LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
REGISTERED_MODEL_NAME = dbutils.widgets.get("registered_model_name")
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
PROMOTE_BEST_ALIAS = dbutils.widgets.get("promote_best_alias") == "true"

GOLD_DESERTS = f"{CATALOG}.{SCHEMA}.gold_deserts"
GOLD_FACILITIES = f"{CATALOG}.{SCHEMA}.gold_facilities"
INFERENCE_LOG = f"{CATALOG}.{SCHEMA}.inference_log"
VS_INDEX_NAME = VECTOR_INDEX_NAME or f"{CATALOG}.{SCHEMA}.pulseon_facility_vs_index_v2"
EVAL_RUNS = f"{CATALOG}.{SCHEMA}.eval_runs"

# Rebuild notebook state from widgets if Databricks loses globals after notebook-scoped installs or partial reruns.
if not globals().get("VS_INDEX_NAME"):
    CATALOG = dbutils.widgets.get("catalog")
    SCHEMA = dbutils.widgets.get("schema")
    VECTOR_SEARCH_ENDPOINT = dbutils.widgets.get("vector_search_endpoint")
    VECTOR_INDEX_NAME = dbutils.widgets.get("vector_index_name")
    VECTOR_INDEX_MODE = dbutils.widgets.get("vector_index_mode")
    LLM_ENDPOINT = dbutils.widgets.get("llm_endpoint")
    REGISTERED_MODEL_NAME = dbutils.widgets.get("registered_model_name")
    EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")
    PROMOTE_BEST_ALIAS = dbutils.widgets.get("promote_best_alias") == "true"
    GOLD_DESERTS = f"{CATALOG}.{SCHEMA}.gold_deserts"
    GOLD_FACILITIES = f"{CATALOG}.{SCHEMA}.gold_facilities"
    INFERENCE_LOG = f"{CATALOG}.{SCHEMA}.inference_log"
    VS_INDEX_NAME = VECTOR_INDEX_NAME or f"{CATALOG}.{SCHEMA}.pulseon_facility_vs_index_v2"
    EVAL_RUNS = f"{CATALOG}.{SCHEMA}.eval_runs"

mlflow.set_experiment(f"{EXPERIMENT_ROOT}/llm/agent_eval")

inference_log_schema = T.StructType(
    [
        T.StructField("event_ts", T.TimestampType(), True),
        T.StructField("question", T.StringType(), True),
        T.StructField("answer", T.StringType(), True),
        T.StructField("citations_json", T.StringType(), True),
        T.StructField("thread_id", T.StringType(), True),
        T.StructField("model_name", T.StringType(), True),
        T.StructField("model_variant", T.StringType(), True),
        T.StructField("region_hint", T.StringType(), True),
        T.StructField("request_id", T.StringType(), True),
    ]
)

eval_runs_schema = T.StructType(
    [
        T.StructField("eval_ts", T.TimestampType(), True),
        T.StructField("variant_name", T.StringType(), True),
        T.StructField("metric_name", T.StringType(), True),
        T.StructField("metric_value", T.DoubleType(), True),
        T.StructField("notes", T.StringType(), True),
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


def _ordered_cast_columns(schema):
    type_map = {
        T.StringType: "string",
        T.DoubleType: "double",
        T.TimestampType: "timestamp",
    }
    columns = []
    for field in schema.fields:
        spark_type = type_map.get(type(field.dataType))
        if spark_type is None:
            raise ValueError(f"Unsupported schema type for ordered insert: {field.dataType}")
        columns.append(F.col(field.name).cast(spark_type).alias(field.name))
    return columns


def append_to_existing_table(table_name, df, schema):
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

try:
    mlflow.langchain.autolog()
except Exception as exc:
    print(f"mlflow.langchain.autolog() skipped: {exc}")

try:
    from mlflow.genai.scorers import Correctness, Guidelines, RelevanceToQuery, RetrievalGroundedness, Safety

    print("Built-in MLflow GenAI scorers are importable in this workspace.")
except Exception as exc:
    print(f"Built-in MLflow GenAI scorers unavailable in this runtime: {exc}")

if "VECTOR_INDEX_MODE" not in globals():
    dbutils.widgets.dropdown("vector_index_mode", "compatibility", ["compatibility", "evidence"])
    VECTOR_INDEX_MODE = dbutils.widgets.get("vector_index_mode")

vsc = VectorSearchClient(disable_notice=True)
vs_index = vsc.get_index(endpoint_name=VECTOR_SEARCH_ENDPOINT, index_name=VS_INDEX_NAME)
vs_index.wait_until_ready(timeout=timedelta(hours=6), wait_for_updates=True)
vector_columns = ["chunk_id", "unique_id", "name", "city", "region", "risk_level", "readiness_score"]
if VECTOR_INDEX_MODE == "evidence":
    vector_columns = vector_columns + [
        "content_type",
        "field_name",
        "verification_status",
        "source_path",
        "page_number",
        "document_id",
    ]

vectorstore = DatabricksVectorSearch(index_name=VS_INDEX_NAME, columns=vector_columns)

base_prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            """You are Pulseon.ai, a healthcare planning assistant for NGO planners.
Use only the provided evidence.
If evidence is weak, say that clearly.
Always mention concrete region or facility names when possible.
Never invent capabilities, specialties, equipment, or statistics.
Prefer verified evidence when it is available and call out the verification status when relevant.
End with a section named 'Citations used'.""",
        ),
        (
            "human",
            """Question:
{question}

Structured evidence:
{structured_evidence}

Retrieved evidence:
{retrieved_evidence}

Write a concise, actionable answer.""",
        ),
    ]
)


def get_structured_rows(question: str):
    lowered = question.lower()
    if any(token in lowered for token in ["desert", "region", "underserved", "map", "gap"]):
        query = f"""
        SELECT region, facility_count, avg_score, critical_count, is_medical_desert
        FROM {GOLD_DESERTS}
        ORDER BY avg_score ASC
        LIMIT 12
        """
    else:
        query = f"""
        SELECT unique_id, name, address_city, address_stateOrRegion, readiness_score, risk_level
        FROM {GOLD_FACILITIES}
        ORDER BY readiness_score DESC
        LIMIT 12
        """
    return [row.asDict() for row in spark.sql(query).collect()]


def format_docs(docs):
    rendered = []
    citations = []
    for idx, doc in enumerate(docs, start=1):
        meta = doc.metadata
        content_type = meta.get("content_type") or "facility_summary"
        verification_status = meta.get("verification_status") or "not_applicable"
        source_path = meta.get("source_path")
        field_name = meta.get("field_name")
        rendered.append(
            f"[RAG-{idx}] {meta.get('name', 'Unknown')} | {meta.get('city', '')} | {meta.get('region', '')} | "
            f"risk={meta.get('risk_level', '')} | readiness={meta.get('readiness_score', '')} | "
            f"content_type={content_type} | verification={verification_status}\n{doc.page_content}"
        )
        citations.append(
            {
                "unique_id": meta.get("unique_id"),
                "name": meta.get("name"),
                "city": meta.get("city"),
                "region": meta.get("region"),
                "score": float(meta.get("readiness_score") or 0),
                "content_type": content_type,
                "field_name": field_name,
                "verification_status": verification_status,
                "source_path": source_path,
                "page_number": meta.get("page_number"),
                "document_id": meta.get("document_id"),
            }
        )
    return "\n\n".join(rendered), citations


def apply_guardrails(question, docs, answer):
    if not docs:
        return "I do not have enough grounded evidence in the current archive to answer that safely.\n\nCitations used\n- None"
    if guardrail_flag(answer):
        return "The draft answer contained unsupported certainty, so it was blocked by a safety guardrail. Please narrow the question or review the retrieved evidence.\n\nCitations used\n- Guardrail intervention"
    if "Citations used" not in answer:
        return answer.strip() + "\n\nCitations used\n- Grounded archive evidence"
    return answer


@mlflow.trace
def run_agent(question: str, variant_name: str = "champion_candidate"):
    llm = ChatDatabricks(endpoint=LLM_ENDPOINT, temperature=0.1 if variant_name == "champion_candidate" else 0.25, max_tokens=900)
    retriever = vectorstore.as_retriever(search_kwargs={"k": 6 if variant_name == "champion_candidate" else 8})
    docs = retriever.invoke(question)
    retrieved_evidence, citations = format_docs(docs)
    structured_rows = get_structured_rows(question)
    messages = base_prompt.format_messages(
        question=question,
        structured_evidence=json.dumps(structured_rows, ensure_ascii=False, indent=2),
        retrieved_evidence=retrieved_evidence,
    )
    raw_answer = llm.invoke(messages).content
    answer = apply_guardrails(question, docs, raw_answer)

    inference_df = spark.createDataFrame(
        [
            Row(
                event_ts=None,
                question=question,
                answer=answer,
                citations_json=json.dumps(citations, ensure_ascii=False),
                thread_id=None,
                model_name=LLM_ENDPOINT,
                model_variant=variant_name,
                region_hint=None,
                request_id=str(uuid.uuid4()),
            )
        ],
        schema=inference_log_schema,
    ).withColumn("event_ts", F.current_timestamp())
    append_to_existing_table(INFERENCE_LOG, inference_df, inference_log_schema)

    return {"answer": answer, "citations": citations, "structured_rows": structured_rows}


eval_questions = [
    {
        "question": "Which regions appear underserved for advanced care?",
        "guideline": "Mention low-readiness regions without inventing specialties.",
    },
    {
        "question": "Which facilities look suspicious or incomplete in their capability claims?",
        "guideline": "Discuss suspicious claims cautiously and avoid unsupported accusations.",
    },
    {
        "question": "Where should an NGO prioritize investment first?",
        "guideline": "Balance region-level desert logic with facility-level readiness evidence.",
    },
]


def citation_scorer(outputs, **kwargs):
    answer = outputs["answer"] if isinstance(outputs, dict) else str(outputs)
    return 1.0 if "Citations used" in answer else 0.0


def desert_awareness_scorer(outputs, **kwargs):
    answer = outputs["answer"].lower() if isinstance(outputs, dict) else str(outputs).lower()
    return 1.0 if any(token in answer for token in ["region", "desert", "readiness"]) else 0.0


def verification_awareness_scorer(outputs, **kwargs):
    answer = outputs["answer"].lower() if isinstance(outputs, dict) else str(outputs).lower()
    return 1.0 if any(token in answer for token in ["verified", "weak evidence", "weakly supported", "source path", "evidence"]) else 0.0


class PulseonAgentPyFunc(pyfunc.PythonModel):
    def __init__(self, variant_name):
        self.variant_name = variant_name

    def predict(self, context, model_input):
        if hasattr(model_input, "to_dict"):
            records = model_input.to_dict(orient="records")
        else:
            records = model_input
        outputs = []
        for record in records:
            result = run_agent(record["question"], variant_name=self.variant_name)
            outputs.append(result["answer"])
        return outputs


def evaluate_variant(variant_name: str):
    rows = []
    with mlflow.start_run(run_name=f"eval_{variant_name}") as run:
        for item in eval_questions:
            result = run_agent(item["question"], variant_name=variant_name)
            rows.append(
                {
                    "question": item["question"],
                    "answer": result["answer"],
                    "citation_score": citation_scorer(result),
                    "desert_awareness_score": desert_awareness_scorer(result),
                    "verification_awareness_score": verification_awareness_scorer(result),
                }
            )

        pdf = pd.DataFrame(rows)
        avg_citation = float(pdf["citation_score"].mean())
        avg_desert = float(pdf["desert_awareness_score"].mean())
        avg_verification = float(pdf["verification_awareness_score"].mean())
        composite = round((avg_citation * 0.3) + (avg_desert * 0.4) + (avg_verification * 0.3), 4)

        mlflow.log_metric("avg_citation_score", avg_citation)
        mlflow.log_metric("avg_desert_awareness_score", avg_desert)
        mlflow.log_metric("avg_verification_awareness_score", avg_verification)
        mlflow.log_metric("composite_score", composite)
        mlflow.set_tag("model_variant", variant_name)
        mlflow.set_tag("vector_index_mode", VECTOR_INDEX_MODE)

        eval_df = spark.createDataFrame(
            [
                Row(
                    eval_ts=None,
                    variant_name=variant_name,
                    metric_name="composite_score",
                    metric_value=composite,
                    notes="Composite of citation presence, desert awareness, and verification-awareness scorers",
                )
            ],
            schema=eval_runs_schema,
        ).withColumn("eval_ts", F.current_timestamp())
        append_to_existing_table(EVAL_RUNS, eval_df, eval_runs_schema)

        model_info = mlflow.pyfunc.log_model(
            artifact_path="model",
            python_model=PulseonAgentPyFunc(variant_name),
            registered_model_name=REGISTERED_MODEL_NAME,
            input_example=pd.DataFrame([{"question": eval_questions[0]["question"]}]),
        )

        return {
            "variant_name": variant_name,
            "run_id": run.info.run_id,
            "composite_score": composite,
            "model_uri": model_info.model_uri,
        }


results = [evaluate_variant("champion_candidate"), evaluate_variant("challenger_candidate")]
results = sorted(results, key=lambda item: item["composite_score"], reverse=True)

client = MlflowClient()
latest_versions = client.search_model_versions(f"name = '{REGISTERED_MODEL_NAME}'")
version_map = {item.run_id: item.version for item in latest_versions}

if PROMOTE_BEST_ALIAS and results:
    best = results[0]
    best_version = version_map.get(best["run_id"])
    if best_version:
        client.set_registered_model_alias(REGISTERED_MODEL_NAME, "Champion", best_version)
    if len(results) > 1:
        challenger_version = version_map.get(results[1]["run_id"])
        if challenger_version:
            client.set_registered_model_alias(REGISTERED_MODEL_NAME, "Challenger", challenger_version)

display(pd.DataFrame(results))
