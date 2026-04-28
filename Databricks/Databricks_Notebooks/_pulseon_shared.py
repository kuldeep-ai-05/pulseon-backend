# Databricks notebook source
# MAGIC %md
# MAGIC # Pulseon Shared Helpers
# MAGIC Upload this notebook into the same Databricks folder as the other notebooks.

# COMMAND ----------
import ast
import hashlib
import json
import re
import time
from typing import Iterable

import requests
from pyspark.sql import functions as F
from pyspark.sql import types as T


def parse_array_literal(value):
    if value is None:
        return []
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value).strip()
    if not text or text.lower() == "null":
        return []
    try:
        parsed = ast.literal_eval(text)
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if str(item).strip()]
    except Exception:
        pass
    return [item.strip() for item in re.split(r"[|;,]\s*", text) if item.strip()]


parse_array_udf = F.udf(parse_array_literal, T.ArrayType(T.StringType()))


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
        "ashanti": "ashanti",
        "bono": "bono",
        "bono east": "bono east",
        "central": "central",
        "eastern": "eastern",
        "greater accra region": "greater accra",
        "greater accra": "greater accra",
        "ashanti region": "ashanti",
        "ashanti": "ashanti",
        "eastern region": "eastern",
        "eastern": "eastern",
        "western region": "western",
        "western": "western",
        "central region": "central",
        "central": "central",
        "volta region": "volta",
        "volta": "volta",
        "northern region": "northern",
        "northern": "northern",
        "upper east region": "upper east",
        "upper east": "upper east",
        "upper west region": "upper west",
        "upper west": "upper west",
        "north east region": "north east",
        "north east": "north east",
        "western north region": "western north",
        "western north": "western north",
        "bono east region": "bono east",
        "bono east": "bono east",
        "ahafo region": "ahafo",
        "ahafo": "ahafo",
        "oti region": "oti",
        "oti": "oti",
        "savannah region": "savannah",
        "savannah": "savannah",
        "bono region": "bono",
        "greater accra metropolitan area": "greater accra",
    }
    return mapping.get(text, text.title())


normalize_region_udf = F.udf(normalize_region_name, T.StringType())


def official_region_name(value):
    normalized = normalize_region_name(value)
    if normalized is None:
        return None
    return REGION_CANONICAL_NAMES.get(normalized, str(normalized).title())


official_region_udf = F.udf(official_region_name, T.StringType())


def safe_text(value):
    if value is None:
        return ""
    text = str(value).strip()
    if not text or text.lower() == "null":
        return ""
    return text


def join_non_empty(values: Iterable[str], sep="\n"):
    parts = [safe_text(value) for value in values if safe_text(value)]
    return sep.join(parts)


def chunk_text(text, chunk_size=1100, chunk_overlap=150):
    text = safe_text(text)
    if not text:
        return []
    if len(text) <= chunk_size:
        return [text]
    chunks = []
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        chunks.append(text[start:end])
        if end == len(text):
            break
        start = max(0, end - chunk_overlap)
    return chunks


def stable_chunk_id(*parts):
    raw = "||".join(safe_text(part) for part in parts)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def wait_for(predicate, description="resource", timeout_s=1200, sleep_s=20):
    started = time.time()
    last_error = None
    while time.time() - started < timeout_s:
        try:
            value = predicate()
            if value:
                return value
        except Exception as exc:
            last_error = exc
        time.sleep(sleep_s)
    if last_error:
        raise TimeoutError(f"Timed out waiting for {description}: {last_error}") from last_error
    raise TimeoutError(f"Timed out waiting for {description}")


def send_backend_webhook(url, token, payload):
    url = safe_text(url)
    token = safe_text(token)
    if not url:
        return {"skipped": True, "reason": "backend_webhook_url missing"}
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    response = requests.post(url, headers=headers, json=payload, timeout=60)
    response.raise_for_status()
    return response.json() if response.content else {"ok": True}


def guardrail_flag(answer):
    lowered = safe_text(answer).lower()
    banned_patterns = [
        "guaranteed cure",
        "100% cure",
        "always available",
        "every facility",
        "all diseases",
        "definitely has",
    ]
    return any(pattern in lowered for pattern in banned_patterns)


def _ring_centroid(points):
    if not points or len(points) < 3:
        return None, None, 0.0

    area_acc = 0.0
    cx_acc = 0.0
    cy_acc = 0.0

    for idx in range(len(points) - 1):
        x1, y1 = points[idx]
        x2, y2 = points[idx + 1]
        cross = (x1 * y2) - (x2 * y1)
        area_acc += cross
        cx_acc += (x1 + x2) * cross
        cy_acc += (y1 + y2) * cross

    if abs(area_acc) < 1e-12:
        xs = [point[0] for point in points]
        ys = [point[1] for point in points]
        return sum(xs) / len(xs), sum(ys) / len(ys), 0.0

    area = area_acc / 2.0
    cx = cx_acc / (6.0 * area)
    cy = cy_acc / (6.0 * area)
    return cx, cy, abs(area)


def geometry_centroid(geometry):
    if not geometry:
        return None, None

    geom_type = geometry.get("type")
    coords = geometry.get("coordinates") or []
    weighted = []

    if geom_type == "Polygon":
        rings = coords[:1]
        for ring in rings:
            cx, cy, area = _ring_centroid(ring)
            if cx is not None and cy is not None:
                weighted.append((cx, cy, area))
    elif geom_type == "MultiPolygon":
        for polygon in coords:
            rings = polygon[:1]
            for ring in rings:
                cx, cy, area = _ring_centroid(ring)
                if cx is not None and cy is not None:
                    weighted.append((cx, cy, area))
    else:
        return None, None

    if not weighted:
        return None, None

    total_area = sum(item[2] for item in weighted)
    if total_area <= 0:
        return weighted[0][0], weighted[0][1]

    centroid_x = sum(item[0] * item[2] for item in weighted) / total_area
    centroid_y = sum(item[1] * item[2] for item in weighted) / total_area
    return centroid_x, centroid_y


def geometry_centroid_from_json(value):
    if value is None:
        return None

    try:
        geometry = json.loads(value) if isinstance(value, str) else value
    except Exception:
        return None

    lng, lat = geometry_centroid(geometry)
    if lng is None or lat is None:
        return None
    return float(lat), float(lng)


geometry_centroid_udf = F.udf(
    geometry_centroid_from_json,
    T.StructType(
        [
            T.StructField("centroid_lat", T.DoubleType(), True),
            T.StructField("centroid_lng", T.DoubleType(), True),
        ]
    ),
)


def sanitize_column_name(name):
    text = safe_text(name)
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
        base = sanitize_column_name(original)
        count = seen.get(base, 0)
        candidate = base if count == 0 else f"{base}_{count + 1}"
        seen[base] = count + 1
        renamed.append((original, candidate))

    for original, candidate in renamed:
        if original != candidate:
            df = df.withColumnRenamed(original, candidate)

    return df, dict(renamed)
