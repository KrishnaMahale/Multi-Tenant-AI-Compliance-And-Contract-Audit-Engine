"""Deterministic database verification of LLM-cited policy chunk IDs."""

from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import text

from app.schemas.findings import FindingItem, VerifiedFinding

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession


CITATION_LOOKUP_SQL = """
SELECT id::text AS id, section_path, content
FROM policy_chunks
WHERE tenant_id = CAST(:tenant_id AS uuid)
  AND id = ANY(CAST(:ids AS uuid[]))
"""


def _parse_valid_uuid(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return str(UUID(value.strip()))
    except (ValueError, AttributeError):
        return None


async def verify_and_enrich_findings(
    session: AsyncSession,
    tenant_id: UUID,
    findings: list[FindingItem],
) -> list[VerifiedFinding]:
    """Verify every cited policy_chunk_id against tenant-scoped policy_chunks."""
    normalized_ids = [_parse_valid_uuid(f.policy_chunk_id) for f in findings]
    unique_valid_ids = sorted({uid for uid in normalized_ids if uid is not None})

    chunk_map: dict[str, tuple[str | None, str]] = {}
    if unique_valid_ids:
        result = await session.execute(
            text(CITATION_LOOKUP_SQL),
            {
                "tenant_id": str(tenant_id),
                "ids": unique_valid_ids,
            },
        )
        for row in result.mappings().all():
            chunk_map[str(row["id"])] = (
                row["section_path"],
                str(row["content"]),
            )

    verified: list[VerifiedFinding] = []
    for finding, candidate_id in zip(findings, normalized_ids, strict=True):
        if candidate_id is not None and candidate_id in chunk_map:
            section_path, content = chunk_map[candidate_id]
            policy_quote = f"{section_path}: {content}" if section_path else content
            verified.append(
                VerifiedFinding(
                    clause_category=finding.clause_category,
                    status=finding.status,
                    severity=finding.severity,
                    contract_quote=finding.contract_quote,
                    policy_chunk_id=candidate_id,
                    policy_quote=policy_quote,
                    reasoning=finding.reasoning,
                    recommendation=finding.recommendation,
                    is_verified_citation=True,
                )
            )
        else:
            verified.append(
                VerifiedFinding(
                    clause_category=finding.clause_category,
                    status=finding.status,
                    severity=finding.severity,
                    contract_quote=finding.contract_quote,
                    policy_chunk_id=None,
                    policy_quote=None,
                    reasoning=finding.reasoning,
                    recommendation=finding.recommendation,
                    is_verified_citation=False,
                )
            )

    return verified
