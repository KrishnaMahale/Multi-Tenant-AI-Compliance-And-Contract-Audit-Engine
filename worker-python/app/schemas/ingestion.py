"""Pydantic v2 request and response schemas for policy ingestion and hybrid search."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class IngestPolicyRequest(BaseModel):
    """Payload sent by gateway-node to trigger policy ingestion."""

    tenant_id: UUID
    policy_document_id: UUID
    storage_key: str = Field(..., min_length=1)


class IngestPolicyResponse(BaseModel):
    """Response returned after successful policy chunking and indexing."""

    status: Literal["INDEXED"]
    policy_document_id: UUID
    chunk_count: int


class PolicySearchRequest(BaseModel):
    """Verification/debug payload for tenant-scoped hybrid policy search."""

    tenant_id: UUID
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=6, ge=1, le=50)


class PolicySearchHit(BaseModel):
    """Single ranked policy chunk returned by hybrid search."""

    chunk_id: str
    policy_document_id: str
    section_path: str | None
    content: str
    rrf_score: float
    dense_score: float
    sparse_score: float


class PolicySearchResponse(BaseModel):
    """Response wrapping ranked policy search hits."""

    hits: list[PolicySearchHit]
