"""Pydantic v2 request and response contracts for internal audit execution."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class RunAuditRequest(BaseModel):
    """Payload sent by gateway-node to trigger a contract compliance audit."""

    tenant_id: UUID
    audit_job_id: UUID
    contract_id: UUID
    storage_key: str = Field(..., min_length=1)


class RunAuditResponse(BaseModel):
    """Response returned by worker-python after completing an audit job."""

    audit_job_id: UUID
    status: Literal["COMPLETED", "FAILED"]
    overall_risk_score: float
    findings_count: int
