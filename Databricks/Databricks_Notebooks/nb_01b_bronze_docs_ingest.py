# Databricks notebook source
# MAGIC %md
# MAGIC # Notebook 01b: Bronze raw-document ingest
# MAGIC Loads one raw document or a folder of raw documents from the Unity Catalog volume into a Bronze Delta table.

# COMMAND ----------
# MAGIC %run ./_pulseon_shared

# COMMAND ----------
import hashlib
import html
import io
import json
import mimetypes
import re
import zipfile
import xml.etree.ElementTree as ET

import mlflow
from pyspark.sql import Window
from pyspark.sql import functions as F
from pyspark.sql import types as T

dbutils.widgets.text("catalog", "workspace")
dbutils.widgets.text("schema", "pulseon")
dbutils.widgets.text("volume", "pulseon_raw")
dbutils.widgets.text("uploaded_file_path", "")
dbutils.widgets.dropdown("recursive_file_lookup", "true", ["true", "false"])
dbutils.widgets.text("experiment_root", "/Shared/pulseon")

CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
VOLUME = dbutils.widgets.get("volume")
UPLOADED_FILE_PATH = dbutils.widgets.get("uploaded_file_path")
RECURSIVE_FILE_LOOKUP = dbutils.widgets.get("recursive_file_lookup").lower() == "true"
EXPERIMENT_ROOT = dbutils.widgets.get("experiment_root")

BRONZE_DOCS_TABLE = f"{CATALOG}.{SCHEMA}.bronze_documents_raw"

if not UPLOADED_FILE_PATH:
    raise ValueError("Set uploaded_file_path to a raw document file or folder stored in the Databricks volume.")


def decode_text_bytes(payload):
    if not payload:
        return ""
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            return payload.decode(encoding)
        except Exception:
            continue
    return payload.decode("utf-8", errors="ignore")


def strip_html_text(raw_text):
    cleaned = re.sub(r"(?is)<(script|style).*?>.*?</\\1>", " ", safe_text(raw_text))
    cleaned = re.sub(r"(?s)<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def looks_like_text(decoded_text):
    text = safe_text(decoded_text)
    if not text:
        return False
    printable = sum(1 for char in text if char.isprintable() or char in "\n\r\t")
    ratio = printable / max(len(text), 1)
    return ratio >= 0.9


def count_sections(text):
    blocks = [block.strip() for block in re.split(r"\n\s*\n", safe_text(text)) if block.strip()]
    return len(blocks)


def extract_docx_text(payload):
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        document_xml = archive.read("word/document.xml")
    namespace = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    root = ET.fromstring(document_xml)
    paragraphs = []
    for paragraph in root.findall(".//w:p", namespace):
        parts = [node.text for node in paragraph.findall(".//w:t", namespace) if node.text]
        line = "".join(parts).strip()
        if line:
            paragraphs.append(line)
    return "\n\n".join(paragraphs)


def extract_pdf_text(payload):
    reader_class = None
    missing_dependency_note = "Install pypdf or PyPDF2 on the cluster to enable PDF text extraction."
    for module_name in ("pypdf", "PyPDF2"):
        try:
            module = __import__(module_name, fromlist=["PdfReader"])
            reader_class = getattr(module, "PdfReader", None)
            if reader_class is not None:
                break
        except Exception:
            continue

    if reader_class is None:
        return "", 0, "dependency_missing", missing_dependency_note

    reader = reader_class(io.BytesIO(payload))
    pages = []
    for page in reader.pages:
        try:
            pages.append(safe_text(page.extract_text()))
        except Exception:
            pages.append("")
    text = "\n\n".join(page for page in pages if safe_text(page))
    status = "extracted" if safe_text(text) else "no_text_extracted"
    return text, len(reader.pages), status, ""


document_extract_schema = T.StructType(
    [
        T.StructField("raw_text", T.StringType(), True),
        T.StructField("mime_type", T.StringType(), True),
        T.StructField("page_count", T.IntegerType(), True),
        T.StructField("section_count", T.IntegerType(), True),
        T.StructField("extraction_status", T.StringType(), True),
        T.StructField("extraction_notes", T.StringType(), True),
        T.StructField("content_sha1", T.StringType(), True),
    ]
)


@F.udf(document_extract_schema)
def extract_document_payload(path, content):
    payload = bytes(content) if content is not None else b""
    source_path = safe_text(path)
    extension_match = re.search(r"\.([A-Za-z0-9]+)$", source_path)
    extension = extension_match.group(1).lower() if extension_match else ""
    mime_type = mimetypes.guess_type(source_path)[0] or "application/octet-stream"
    content_sha1 = hashlib.sha1(payload).hexdigest() if payload else None

    raw_text = ""
    page_count = 0
    extraction_status = "empty"
    extraction_notes = ""

    try:
        if not payload:
            extraction_notes = "The input document had no binary content."
        elif extension in {"txt", "md", "csv", "json", "xml", "yaml", "yml"}:
            raw_text = decode_text_bytes(payload)
            extraction_status = "extracted"
            page_count = 1
        elif extension in {"html", "htm"}:
            raw_text = strip_html_text(decode_text_bytes(payload))
            extraction_status = "extracted"
            page_count = 1
        elif extension == "docx":
            raw_text = extract_docx_text(payload)
            extraction_status = "extracted" if safe_text(raw_text) else "no_text_extracted"
            page_count = 1 if safe_text(raw_text) else 0
        elif extension == "pdf":
            raw_text, page_count, extraction_status, extraction_notes = extract_pdf_text(payload)
        else:
            fallback_text = decode_text_bytes(payload)
            if looks_like_text(fallback_text):
                raw_text = fallback_text
                extraction_status = "extracted_with_fallback"
                page_count = 1
            else:
                extraction_status = "unsupported_format"
                extraction_notes = f"Unsupported file extension: {extension or 'unknown'}"
    except Exception as exc:
        extraction_status = "extract_error"
        extraction_notes = str(exc)

    raw_text = safe_text(raw_text)
    if extraction_status == "extracted" and not raw_text:
        extraction_status = "no_text_extracted"

    return (
        raw_text,
        mime_type,
        int(page_count or 0),
        int(count_sections(raw_text)),
        extraction_status,
        safe_text(extraction_notes),
        content_sha1,
    )


mlflow.set_experiment(f"{EXPERIMENT_ROOT}/etl/bronze_docs_ingest")

with mlflow.start_run(run_name="bronze_docs_ingest"):
    raw_documents_df = (
        spark.read.format("binaryFile")
        .option("recursiveFileLookup", str(RECURSIVE_FILE_LOOKUP).lower())
        .load(UPLOADED_FILE_PATH)
    )

    source_count = raw_documents_df.count()
    if source_count == 0:
        raise ValueError(f"No files found at uploaded_file_path={UPLOADED_FILE_PATH}")

    extracted_df = raw_documents_df.withColumn("document_payload", extract_document_payload(F.col("path"), F.col("content")))

    current_batch_df = extracted_df.select(
        F.sha2(
            F.concat_ws(
                "||",
                F.col("path"),
                F.col("length").cast("string"),
                F.col("modificationTime").cast("string"),
            ),
            256,
        ).alias("document_id"),
        F.col("path").alias("source_path"),
        F.regexp_extract(F.col("path"), r"([^/]+)$", 1).alias("source_file_name"),
        F.lower(F.regexp_extract(F.col("path"), r"\.([A-Za-z0-9]+)$", 1)).alias("source_extension"),
        F.col("modificationTime").alias("source_modification_time"),
        F.col("length").cast("bigint").alias("source_length_bytes"),
        F.col("document_payload.mime_type").alias("mime_type"),
        F.lit("raw_document").alias("input_kind"),
        F.col("document_payload.raw_text").alias("raw_text"),
        F.length(F.col("document_payload.raw_text")).cast("bigint").alias("raw_text_length"),
        F.col("document_payload.page_count").cast("int").alias("page_count"),
        F.col("document_payload.section_count").cast("int").alias("section_count"),
        F.col("document_payload.extraction_status").alias("extraction_status"),
        F.col("document_payload.extraction_notes").alias("extraction_notes"),
        F.col("document_payload.content_sha1").alias("content_sha1"),
        F.to_json(
            F.struct(
                F.col("path").alias("source_path"),
                F.col("length").cast("bigint").alias("source_length_bytes"),
                F.col("modificationTime").alias("source_modification_time"),
                F.col("document_payload.mime_type").alias("detected_mime_type"),
                F.col("document_payload.extraction_status").alias("extraction_status"),
                F.col("document_payload.extraction_notes").alias("extraction_notes"),
                F.col("document_payload.page_count").alias("page_count"),
                F.col("document_payload.section_count").alias("section_count"),
            )
        ).alias("metadata_json"),
        F.current_timestamp().alias("ingested_at"),
    )

    existing_df = spark.table(BRONZE_DOCS_TABLE)
    merged_df = existing_df.unionByName(current_batch_df, allowMissingColumns=True)

    dedupe_window = Window.partitionBy("document_id").orderBy(
        F.col("source_modification_time").desc_nulls_last(),
        F.col("ingested_at").desc_nulls_last(),
        F.col("source_path").asc_nulls_last(),
    )

    merged_df = (
        merged_df.withColumn("_row_num", F.row_number().over(dedupe_window))
        .filter(F.col("_row_num") == 1)
        .drop("_row_num")
    )

    merged_df.write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(BRONZE_DOCS_TABLE)

    batch_status_counts = {
        row["extraction_status"]: row["count"]
        for row in current_batch_df.groupBy("extraction_status").count().collect()
    }

    mlflow.log_param("uploaded_file_path", UPLOADED_FILE_PATH)
    mlflow.log_param("recursive_file_lookup", str(RECURSIVE_FILE_LOOKUP).lower())
    mlflow.log_metric("bronze_documents_batch_count", source_count)
    mlflow.log_metric("bronze_documents_total_count", merged_df.count())
    mlflow.log_metric(
        "bronze_documents_successful_extractions",
        sum(
            count
            for status, count in batch_status_counts.items()
            if status in {"extracted", "extracted_with_fallback"}
        ),
    )
    mlflow.log_dict(batch_status_counts, "document_extraction_status.json")

    print(
        json.dumps(
            {
                "bronze_docs_table": BRONZE_DOCS_TABLE,
                "uploaded_file_path": UPLOADED_FILE_PATH,
                "recursive_file_lookup": RECURSIVE_FILE_LOOKUP,
                "batch_document_count": source_count,
                "total_document_count": merged_df.count(),
                "batch_status_counts": batch_status_counts,
            },
            indent=2,
        )
    )
