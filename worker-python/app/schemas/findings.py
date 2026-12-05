"""Pydantic v2 schemas for structured compliance audit findings and citations."""

from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field


class FindingItem(BaseModel):
    """Single structured compliance finding produced by an LLM domain chain."""

    clause_category: Literal["DATA_PRIVACY", "SLA", "LIABILITY"]
    status: Literal["PASS", "FLAGGED", "MISSING"]
    severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    contract_quote: str = Field(..., min_length=1)
    policy_chunk_id: str | None = None
    reasoning: str = Field(..., min_length=1)
    recommendation: str | None = None


class DomainAuditResult(BaseModel):
    """Structured output wrapper returned by each domain audit chain."""

    findings: list[FindingItem] = Field(default_factory=list)


@dataclass(frozen=True)
class VerifiedFinding:
    """Compliance finding after deterministic DB verification of cited policy chunks."""

    clause_category: Literal["DATA_PRIVACY", "SLA", "LIABILITY"]
    status: Literal["PASS", "FLAGGED", "MISSING"]
    severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    contract_quote: str
    policy_chunk_id: str | None
    policy_quote: str | None
    reasoning: str
    recommendation: str | None
    is_verified_citation: bool
