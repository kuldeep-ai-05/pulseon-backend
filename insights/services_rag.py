from urllib.parse import quote

import requests
from django.conf import settings


class DatabricksVectorSearchRAG:
    DEFAULT_COLUMNS = [
        "chunk_id",
        "unique_id",
        "name",
        "city",
        "region",
        "risk_level",
        "readiness_score",
        "content",
    ]

    def __init__(self, index_name: str | None = None, result_count: int | None = None):
        self.host = settings.DATABRICKS_HOST.rstrip("/")
        self.token = settings.DATABRICKS_TOKEN
        self.index_name = index_name or settings.DATABRICKS_VECTOR_INDEX_NAME or self._default_index_name()
        self.result_count = int(result_count or settings.DATABRICKS_RAG_RESULT_COUNT or 5)
        self.timeout_s = 8

        if not self.host:
            raise ValueError("DATABRICKS_HOST is not configured.")
        if not self.token:
            raise ValueError("DATABRICKS_TOKEN is not configured.")
        if not self.index_name:
            raise ValueError("DATABRICKS_VECTOR_INDEX_NAME is not configured.")

        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }

    @staticmethod
    def _clean(value):
        return (value or "").strip()

    def _default_index_name(self) -> str:
        catalog = self._clean(settings.DATABRICKS_UC_CATALOG)
        schema = self._clean(settings.DATABRICKS_UC_SCHEMA)
        if not catalog or not schema:
            return ""
        return f"{catalog}.{schema}.pulseon_facility_vs_index"

    def _query_url(self) -> str:
        encoded_index_name = quote(self.index_name, safe="")
        return f"{self.host}/api/2.0/vector-search/indexes/{encoded_index_name}/query"

    @staticmethod
    def _column_names_from_manifest(manifest) -> list[str]:
        names = []
        for column in manifest.get("columns", []):
            if isinstance(column, dict):
                names.append(
                    column.get("name")
                    or column.get("column_name")
                    or column.get("field_name")
                    or ""
                )
            else:
                names.append(str(column))
        return names

    @staticmethod
    def _rows_from_response(payload) -> tuple[list[str], list[list]]:
        manifest = payload.get("manifest", {}) if isinstance(payload, dict) else {}
        column_names = DatabricksVectorSearchRAG._column_names_from_manifest(manifest)

        result = payload.get("result", {}) if isinstance(payload, dict) else {}
        rows = result.get("data_array")
        if rows is None:
            rows = result.get("data") or []

        if not column_names and rows and isinstance(rows[0], dict):
            column_names = list(rows[0].keys())
            rows = [[row.get(name) for name in column_names] for row in rows]

        return column_names, rows

    def _parse_results(self, payload) -> list[dict]:
        column_names, rows = self._rows_from_response(payload)
        scores = []
        if isinstance(payload, dict):
            scores = payload.get("result", {}).get("scores") or []
        parsed = []

        for row_index, row in enumerate(rows):
            item = {}
            for idx, name in enumerate(column_names):
                if not name:
                    continue
                item[name] = row[idx] if idx < len(row) else None

            score = (
                item.pop("_score", None)
                or item.pop("score", None)
                or item.pop("similarity_score", None)
                or (scores[row_index] if row_index < len(scores) else None)
            )
            content = item.pop("content", None) or item.get("full_text")

            item["_score"] = float(score) if score is not None else None
            item["full_text"] = content
            parsed.append(item)

        return parsed

    def retrieve(self, query: str, top_k: int = 5, filters=None) -> list[dict]:
        payload = {
            "query_text": query,
            "columns": self.DEFAULT_COLUMNS,
            "num_results": max(1, min(int(top_k or self.result_count), 20)),
            "query_type": "HYBRID",
        }
        if filters is not None:
            payload["filters"] = filters

        response = requests.post(self._query_url(), headers=self.headers, json=payload, timeout=self.timeout_s)
        if response.status_code in {404, 405}:
            # Databricks Vector Search docs reference POST, but examples use GET with a JSON body.
            response = requests.request("GET", self._query_url(), headers=self.headers, json=payload, timeout=self.timeout_s)
        try:
            response.raise_for_status()
        except requests.HTTPError as exc:
            message = f"{exc}; response={response.text[:1000]}"
            raise requests.HTTPError(message, response=response) from exc
        return self._parse_results(response.json())


# Backward-compatible alias for older imports.
LocalDatabricksRAG = DatabricksVectorSearchRAG
