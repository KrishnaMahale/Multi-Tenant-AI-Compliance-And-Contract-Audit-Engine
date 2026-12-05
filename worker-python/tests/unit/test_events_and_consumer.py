"""Unit tests for AuditProgressPublisher and JobConsumer routing."""

import json
from collections.abc import Coroutine
from typing import Any, TypeVar
from unittest.mock import AsyncMock

from app.core.events import (
    SNAPSHOT_TTL_SECONDS,
    AuditProgressPublisher,
    build_progress_channel,
    build_snapshot_key,
)
from app.workers.job_consumer import JobConsumer

T = TypeVar("T")


def _run_coro(coro: Coroutine[Any, Any, T]) -> T:
    try:
        while True:
            coro.send(None)
    except StopIteration as exc:
        return exc.value


def test_progress_publisher_publishes_and_caches_snapshot() -> None:
    mock_redis = AsyncMock()
    publisher = AuditProgressPublisher(redis_client=mock_redis)

    tenant_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    audit_job_id = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

    _run_coro(
        publisher.publish(
            tenant_id=tenant_id,
            audit_job_id=audit_job_id,
            stage="PARSING_CONTRACT",
            progress_pct=20,
            message="Parsing contract",
        )
    )

    expected_channel = build_progress_channel(tenant_id, audit_job_id)
    expected_snapshot_key = build_snapshot_key(tenant_id, audit_job_id)

    mock_redis.setex.assert_called_once()
    setex_args = mock_redis.setex.call_args.args
    assert setex_args[0] == expected_snapshot_key
    assert setex_args[1] == SNAPSHOT_TTL_SECONDS
    payload = json.loads(setex_args[2])
    assert payload["audit_job_id"] == audit_job_id
    assert payload["stage"] == "PARSING_CONTRACT"
    assert payload["progress_pct"] == 20

    mock_redis.publish.assert_called_once()
    pub_args = mock_redis.publish.call_args.args
    assert pub_args[0] == expected_channel
    assert pub_args[1] == setex_args[2]


def test_job_consumer_routes_policy_ingest_and_contract_audit() -> None:
    consumer = JobConsumer()
    consumer._handle_policy_ingest = AsyncMock()  # type: ignore[method-assign]
    consumer._handle_contract_audit = AsyncMock()  # type: ignore[method-assign]

    policy_env = {
        "type": "POLICY_INGEST",
        "tenantId": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "policyDocumentId": "11111111-1111-1111-1111-111111111111",
        "storageKey": "tenants/a/policies/1/policy.pdf",
    }
    audit_env = {
        "type": "CONTRACT_AUDIT",
        "tenantId": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "auditJobId": "22222222-2222-2222-2222-222222222222",
        "contractId": "33333333-3333-3333-3333-333333333333",
        "storageKey": "tenants/a/contracts/3/contract.pdf",
    }

    _run_coro(consumer._dispatch_envelope(policy_env))
    _run_coro(consumer._dispatch_envelope(audit_env))

    consumer._handle_policy_ingest.assert_called_once_with(policy_env)
    consumer._handle_contract_audit.assert_called_once_with(audit_env)
