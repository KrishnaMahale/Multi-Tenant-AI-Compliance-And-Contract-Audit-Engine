"""LLM factory returning a structured-output, retry-wrapped Runnable."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from app.core.config import settings
from app.schemas.findings import DomainAuditResult

if TYPE_CHECKING:
    from langchain_core.runnables import Runnable


def get_structured_audit_llm() -> Runnable[Any, Any]:
    """Build the configured LLM bound to DomainAuditResult json_schema with retries."""
    if settings.LLM_PROVIDER == "openai":
        from langchain_openai import ChatOpenAI

        if not settings.OPENAI_API_KEY:
            raise ValueError("OPENAI_API_KEY must be set when LLM_PROVIDER='openai'")

        model = ChatOpenAI(
            model=settings.LLM_MODEL,
            temperature=settings.LLM_TEMPERATURE,
            api_key=settings.OPENAI_API_KEY,
        )
    else:
        from langchain_google_genai import ChatGoogleGenerativeAI

        if not settings.GOOGLE_API_KEY:
            raise ValueError("GOOGLE_API_KEY must be set when LLM_PROVIDER='google'")

        model = ChatGoogleGenerativeAI(
            model=settings.LLM_MODEL,
            temperature=settings.LLM_TEMPERATURE,
            google_api_key=settings.GOOGLE_API_KEY,
        )

    structured = model.with_structured_output(
        DomainAuditResult,
        method="json_schema",
    )
    return structured.with_retry(stop_after_attempt=3)
