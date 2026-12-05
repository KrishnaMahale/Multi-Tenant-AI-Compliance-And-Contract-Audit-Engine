"""Unit tests for deterministic citation verification guard and risk score calculation."""

from collections.abc import Coroutine
from typing import Any, TypeVar
from unittest.mock import AsyncMock, MagicMock
from uuid import UUID

import pytest

from app.chains.audit_chain import calculate_risk_score
from app.chains.citation_guard import (
    CITATION_LOOKUP_SQL,
    verify_and_enrich_findings,
)
from app.schemas.findings import FindingItem

T = TypeVar("T")


def _run_coro(coro: Coroutine[Any, Any, T]) -> T:
    try:
        while True:
            coro.send(None)
    except StopIteration as exc:
        return exc.value


def test_citation_lookup_sql_is_tenant_scoped() -> None:
    assert "WHERE tenant_id = CAST(:tenant_id AS uuid)" in CITATION_LOOKUP_SQL
    assert "AND id = ANY(CAST(:ids AS uuid[]))" in CITATION_LOOKUP_SQL


def test_verify_and_enrich_findings_accepts_valid_and_rejects_hallucinated_ids() -> None:
    tenant_id = UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    valid_chunk_id = "11111111-1111-1111-1111-111111111111"
    hallucinated_chunk_id = "99999999-9999-9999-9999-999999999999"

    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = [
        {
            "id": valid_chunk_id,
            "section_path": "Data Privacy > Encryption",
            "content": "All customer PII must be encrypted with AES-256.",
        }
    ]
    mock_session = AsyncMock()
    mock_session.execute.return_value = mock_result

    findings = [
        FindingItem(
            clause_category="DATA_PRIVACY",
            status="FLAGGED",
            severity="HIGH",
            contract_quote="Vendor stores PII in plain text.",
            policy_chunk_id=valid_chunk_id,
            reasoning="Violates AES-256 encryption requirement.",
            recommendation="Require AES-256 encryption at rest.",
        ),
        FindingItem(
            clause_category="SLA",
            status="MISSING",
            severity="MEDIUM",
            contract_quote="No uptime SLA specified.",
            policy_chunk_id=hallucinated_chunk_id,
            reasoning="Missing 99.9% uptime SLA.",
            recommendation="Add 99.9% uptime SLA.",
        ),
        FindingItem(
            clause_category="LIABILITY",
            status="FLAGGED",
            severity="CRITICAL",
            contract_quote="Unlimited liability waived.",
            policy_chunk_id="not-a-uuid",
            reasoning="Invalid citation format.",
            recommendation="Cap liability appropriately.",
        ),
    ]

    verified = _run_coro(
        verify_and_enrich_findings(
            session=mock_session,
            tenant_id=tenant_id,
            findings=findings,
        )
    )

    assert len(verified) == 3

    assert verified[0].is_verified_citation is True
    assert verified[0].policy_chunk_id == valid_chunk_id
    assert (
        verified[0].policy_quote
        == "Data Privacy > Encryption: All customer PII must be encrypted with AES-256."
    )

    assert verified[1].is_verified_citation is False
    assert verified[1].policy_chunk_id is None
    assert verified[1].policy_quote is None

    assert verified[2].is_verified_citation is False
    assert verified[2].policy_chunk_id is None
    assert verified[2].policy_quote is None

    call_params = mock_session.execute.call_args.args[1]
    assert call_params["tenant_id"] == str(tenant_id)
    assert call_params["ids"] == [valid_chunk_id, hallucinated_chunk_id]


def test_calculate_risk_score_weights_and_cap() -> None:
    findings = [
        FindingItem(
            clause_category="DATA_PRIVACY",
            status="PASS",
            severity="CRITICAL",
            contract_quote="AES-256 used.",
            policy_chunk_id=None,
            reasoning="Compliant.",
            recommendation=None,
        ),
        FindingItem(
            clause_category="SLA",
            status="FLAGGED",
            severity="HIGH",
            contract_quote="95% uptime.",
            policy_chunk_id=None,
            reasoning="Below 99.9%.",
            recommendation="Increase to 99.9%.",
        ),
        FindingItem(
            clause_category="LIABILITY",
            status="MISSING",
            severity="CRITICAL",
            contract_quote="No indemnification clause.",
            policy_chunk_id=None,
            reasoning="Missing indemnification.",
            recommendation="Add indemnification.",
        ),
    ]

    # PASS is ignored; HIGH (20) + CRITICAL (35) = 55.0
    assert calculate_risk_score(findings) == pytest.approx(55.0)

    # Capped at 100.0
    capped = [findings[2], findings[2], findings[2]]  # 35 * 3 = 105 -> 100.0
    assert calculate_risk_score(capped) == pytest.approx(100.0)
