"""Dedicated unit tests for the deterministic citation verification guard."""

from collections.abc import Coroutine
from typing import Any, TypeVar
from unittest.mock import AsyncMock, MagicMock
from uuid import UUID

from app.chains.citation_guard import verify_and_enrich_findings
from app.schemas.findings import FindingItem

T = TypeVar("T")


def _run_coro(coro: Coroutine[Any, Any, T]) -> T:
    try:
        while True:
            coro.send(None)
    except StopIteration as exc:
        return exc.value


def test_citation_guard_strips_other_tenant_and_fabricated_uuids() -> None:
    tenant_a = UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    tenant_a_chunk = "11111111-1111-1111-1111-111111111111"
    tenant_b_chunk = "22222222-2222-2222-2222-222222222222"
    fabricated_chunk = "33333333-3333-3333-3333-333333333333"

    # Simulate DB returning only tenant_a_chunk because query filters by tenant_id
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = [
        {
            "id": tenant_a_chunk,
            "section_path": "Security > Encryption",
            "content": "Data at rest must use AES-256 encryption.",
        }
    ]
    mock_session = AsyncMock()
    mock_session.execute.return_value = mock_result

    findings = [
        FindingItem(
            clause_category="DATA_PRIVACY",
            status="FLAGGED",
            severity="HIGH",
            contract_quote="Vendor uses unencrypted storage.",
            policy_chunk_id=tenant_a_chunk,
            reasoning="Violates AES-256 policy.",
            recommendation="Enable AES-256.",
        ),
        FindingItem(
            clause_category="SLA",
            status="FLAGGED",
            severity="MEDIUM",
            contract_quote="98% uptime.",
            policy_chunk_id=tenant_b_chunk,
            reasoning="Cross-tenant UUID should be stripped.",
            recommendation="Increase to 99.9%.",
        ),
        FindingItem(
            clause_category="LIABILITY",
            status="MISSING",
            severity="CRITICAL",
            contract_quote="No cap.",
            policy_chunk_id=fabricated_chunk,
            reasoning="Fabricated UUID should be stripped.",
            recommendation="Add cap.",
        ),
    ]

    verified = _run_coro(
        verify_and_enrich_findings(
            session=mock_session,
            tenant_id=tenant_a,
            findings=findings,
        )
    )

    assert verified[0].is_verified_citation is True
    assert verified[0].policy_chunk_id == tenant_a_chunk
    assert (
        verified[0].policy_quote
        == "Security > Encryption: Data at rest must use AES-256 encryption."
    )

    assert verified[1].is_verified_citation is False
    assert verified[1].policy_chunk_id is None
    assert verified[1].policy_quote is None

    assert verified[2].is_verified_citation is False
    assert verified[2].policy_chunk_id is None
    assert verified[2].policy_quote is None
