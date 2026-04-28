import logging
import re
import time

import requests
from django.conf import settings

from .services_databricks import DatabricksSQLService

logger = logging.getLogger(__name__)


class DatabricksGenieService:
    """Small wrapper around Databricks AI/BI Genie for structured questions."""

    TEXT_KEYS = {"answer", "content", "response", "summary", "text"}
    SQL_KEYS = {"generated_sql", "query", "query_text", "sql", "statement"}
    FAILED_STATES = {"cancelled", "canceled", "error", "failed"}
    READY_STATES = {"completed", "done", "ready", "succeeded", "success"}
    DISALLOWED_SQL = {
        "alter",
        "create",
        "delete",
        "drop",
        "grant",
        "insert",
        "merge",
        "revoke",
        "truncate",
        "update",
    }

    def __init__(self, host, token, space_id, enabled=True, sql_service=None, timeout=12):
        self.host = (host or "").rstrip("/")
        self.token = token or ""
        self.space_id = space_id or ""
        self.enabled = bool(enabled)
        self.timeout = timeout
        self.sql = sql_service or DatabricksSQLService.from_settings()

    @classmethod
    def from_settings(cls):
        return cls(
            host=getattr(settings, "DATABRICKS_HOST", ""),
            token=getattr(settings, "DATABRICKS_TOKEN", ""),
            space_id=getattr(settings, "DATABRICKS_GENIE_SPACE_ID", ""),
            enabled=getattr(settings, "DATABRICKS_GENIE_ENABLED", False),
        )

    def is_available(self):
        return bool(self.enabled and self.host and self.token and self.space_id)

    def ask(self, question, system_context=None, poll_attempts=14, poll_interval=1.5, row_limit=20):
        if not self.is_available():
            return {
                "ok": False,
                "source": "databricks_genie",
                "warning": "Databricks Genie is not configured.",
                "rows": [],
                "row_count": 0,
            }

        prompt = self._build_prompt(question, system_context)
        start_payload = self._start_conversation(prompt)
        conversation_id = self._conversation_id(start_payload)
        message_id = self._message_id(start_payload)
        message_payload = start_payload

        if conversation_id and message_id:
            message_payload = self._poll_message(conversation_id, message_id, poll_attempts, poll_interval)

        answer = self._extract_text(message_payload, prompt)
        sql = self._extract_sql(message_payload)
        rows = []
        sql_warning = ""

        if sql:
            try:
                rows = self._execute_select(sql, row_limit=row_limit)
            except Exception as exc:
                logger.exception("Databricks Genie SQL execution failed.")
                sql_warning = str(exc)

        return {
            "ok": True,
            "source": "databricks_genie",
            "answer": answer,
            "rows": rows[:row_limit],
            "row_count": len(rows),
            "sql_preview": self._safe_sql_preview(sql),
            "conversation_id": conversation_id,
            "message_id": message_id,
            "status": self._status(message_payload),
            "warning": sql_warning,
        }

    def compact_for_prompt(self, result, row_limit=10):
        if not result or not result.get("ok"):
            return "Databricks Genie result: unavailable."

        rows = result.get("rows") or []
        lines = ["Databricks Genie result:"]
        answer = str(result.get("answer") or "").strip()
        if answer and not rows and "workspace.pulseon" not in answer.lower():
            lines.append(f"Answer: {answer[:1600]}")
        if rows:
            lines.append(f"Structured rows ({min(len(rows), row_limit)} shown): {rows[:row_limit]}")
        if result.get("warning"):
            lines.append(f"Warning: {result['warning']}")
        return "\n".join(lines)

    def _url(self, path):
        return f"{self.host}{path}"

    def _headers(self):
        return {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }

    @staticmethod
    def _build_prompt(question, system_context):
        question = str(question or "").strip()
        context = str(system_context or "").strip()
        if not context:
            return question
        return f"{context}\n\nUser question:\n{question}"

    def _request(self, method, path, **kwargs):
        response = requests.request(
            method,
            self._url(path),
            headers=self._headers(),
            timeout=self.timeout,
            **kwargs,
        )
        response.raise_for_status()
        if not response.content:
            return {}
        return response.json()

    def _start_conversation(self, prompt):
        path = f"/api/2.0/genie/spaces/{self.space_id}/start-conversation"
        errors = []
        for payload in ({"content": prompt}, {"message": prompt}):
            try:
                return self._request("POST", path, json=payload)
            except requests.HTTPError as exc:
                errors.append(str(exc))
                if exc.response is None or exc.response.status_code not in {400, 422}:
                    raise
        raise RuntimeError(f"Unable to start Genie conversation: {'; '.join(errors)}")

    def _poll_message(self, conversation_id, message_id, poll_attempts, poll_interval):
        path = (
            f"/api/2.0/genie/spaces/{self.space_id}/conversations/"
            f"{conversation_id}/messages/{message_id}"
        )
        latest = {}
        for _ in range(max(1, int(poll_attempts or 1))):
            latest = self._request("GET", path)
            status = self._status(latest)
            if status in self.FAILED_STATES:
                raise RuntimeError(f"Databricks Genie message failed with status: {status}")
            if status in self.READY_STATES or self._extract_sql(latest):
                return latest
            time.sleep(max(0.1, float(poll_interval or 0.1)))
        return latest

    @classmethod
    def _find_key(cls, payload, keys):
        if isinstance(payload, dict):
            for key, value in payload.items():
                if str(key) in keys and value not in (None, ""):
                    return value
            for value in payload.values():
                found = cls._find_key(value, keys)
                if found not in (None, ""):
                    return found
        elif isinstance(payload, list):
            for item in payload:
                found = cls._find_key(item, keys)
                if found not in (None, ""):
                    return found
        return None

    @staticmethod
    def _path(payload, *keys):
        current = payload
        for key in keys:
            if not isinstance(current, dict):
                return None
            current = current.get(key)
        return current

    @classmethod
    def _conversation_id(cls, payload):
        return (
            cls._find_key(payload, {"conversation_id"})
            or cls._path(payload, "conversation", "id")
            or cls._path(payload, "conversation", "conversation_id")
        )

    @classmethod
    def _message_id(cls, payload):
        return (
            cls._find_key(payload, {"message_id"})
            or cls._path(payload, "message", "id")
            or cls._path(payload, "message", "message_id")
        )

    @classmethod
    def _status(cls, payload):
        status = cls._find_key(payload, {"status", "state"})
        return str(status or "").strip().lower()

    @classmethod
    def _extract_text(cls, payload, original_prompt):
        original = re.sub(r"\s+", " ", str(original_prompt or "")).strip().lower()
        candidates = []

        def collect(value, key_name=""):
            if isinstance(value, dict):
                for key, child in value.items():
                    collect(child, str(key).lower())
            elif isinstance(value, list):
                for child in value:
                    collect(child, key_name)
            elif isinstance(value, str) and key_name in cls.TEXT_KEYS:
                text = value.strip()
                normalized = re.sub(r"\s+", " ", text).strip().lower()
                if text and normalized != original and not cls._looks_like_select(text):
                    candidates.append(text)

        collect(payload)
        return max(candidates, key=len) if candidates else ""

    @classmethod
    def _extract_sql(cls, payload):
        candidates = []

        def collect(value, key_name=""):
            if isinstance(value, dict):
                for key, child in value.items():
                    collect(child, str(key).lower())
            elif isinstance(value, list):
                for child in value:
                    collect(child, key_name)
            elif isinstance(value, str):
                text = value.strip()
                if key_name in cls.SQL_KEYS and cls._looks_like_select(text):
                    candidates.append(text)

        collect(payload)
        return candidates[0] if candidates else ""

    @staticmethod
    def _looks_like_select(sql):
        compact = re.sub(r"\s+", " ", str(sql or "").strip()).lower()
        return compact.startswith("select ") or compact.startswith("with ")

    def _execute_select(self, sql, row_limit=20):
        compact = re.sub(r"\s+", " ", str(sql or "").strip()).lower()
        if not self._looks_like_select(sql):
            raise ValueError("Genie returned a non-read-only SQL statement.")
        if any(re.search(rf"\b{keyword}\b", compact) for keyword in self.DISALLOWED_SQL):
            raise ValueError("Genie returned SQL containing a disallowed write operation.")
        rows = self.sql.fetch_all(sql)
        return rows[:row_limit]

    @staticmethod
    def _safe_sql_preview(sql):
        text = re.sub(r"\s+", " ", str(sql or "").strip())
        if not text:
            return ""
        return text[:500]
