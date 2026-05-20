import logging
import re

from django.conf import settings
from openai import OpenAI

logger = logging.getLogger(__name__)


def _fallback_thread_title(message: str) -> str:
    text = " ".join((message or "").strip().split())
    if not text:
        return "New Thread"

    cleaned = re.sub(r"[^\w\s\-/,]", "", text).strip()
    if not cleaned:
        return "New Thread"

    words = cleaned.split()
    short = " ".join(words[:8]).strip()
    if len(words) > 8:
        short = f"{short}..."

    return short[:80] or "New Thread"


def _sanitize_title(title: str) -> str:
    cleaned = re.sub(r"\s+", " ", _coerce_llm_text(title).strip()).strip("\"'`")
    cleaned = re.sub(r"^(title|summary)\s*:\s*", "", cleaned, flags=re.IGNORECASE)
    return cleaned[:80].strip() or "New Thread"


def _coerce_llm_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "".join(_coerce_llm_text(item) for item in value)
    if isinstance(value, dict):
        for key in ("text", "content", "output_text"):
            if key in value:
                return _coerce_llm_text(value.get(key))
        return ""
    return str(value)


def generate_thread_title(message: str) -> str:
    text = (message or "").strip()
    if not text:
        return "New Thread"

    if not settings.DATABRICKS_HOST or not settings.DATABRICKS_TOKEN or not settings.DATABRICKS_SERVING_MODEL:
        return _fallback_thread_title(text)

    try:
        client = OpenAI(
            api_key=settings.DATABRICKS_TOKEN,
            base_url=f"{settings.DATABRICKS_HOST}/serving-endpoints",
            timeout=8.0,
            max_retries=0,
        )
        response = client.chat.completions.create(
            model=settings.DATABRICKS_SERVING_MODEL,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You create short chat thread titles for a healthcare intelligence workspace. "
                        "Return only one concise title, 3 to 7 words, no quotes, no punctuation at the end."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Summarize this user query as a short thread title:\n\n{text}",
                },
            ],
            temperature=0.1,
            max_tokens=18,
        )
        title = _coerce_llm_text(response.choices[0].message.content)
        return _sanitize_title(title)
    except Exception:
        logger.exception("Failed to generate Databricks-backed thread title.")
        return _fallback_thread_title(text)
