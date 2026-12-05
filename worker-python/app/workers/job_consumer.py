"""Background job consumer supporting Redis BRPOP (with DLQ) and AWS SQS."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any
from uuid import UUID

from sqlalchemy import text

from app.chains.audit_chain import ContractAuditOrchestrator
from app.core.config import settings
from app.core.events import AuditProgressPublisher
from app.ingestion.chunker import chunk_document_async
from app.ingestion.parser import parse_document_async
from app.ingestion.storage_loader import fetch_document_to_tempfile
from app.rag.embeddings import embed_documents
from app.rag.vector_store import (
    replace_policy_chunks,
    update_policy_document_status,
)
from app.schemas.audit_contract import RunAuditRequest

logger = logging.getLogger(__name__)

REDIS_JOBS_QUEUE_KEY = "clauseguard:jobs:queue"
REDIS_JOBS_DLQ_KEY = "clauseguard:jobs:dlq"
MAX_REDIS_RETRIES = 3


class JobConsumer:
    """Resilient async background consumer for POLICY_INGEST and CONTRACT_AUDIT jobs."""

    def __init__(self) -> None:
        self._stop_event = asyncio.Event()
        self._task: asyncio.Task[None] | None = None
        self._publisher = AuditProgressPublisher()

    def start(self) -> None:
        """Start the background consumer loop."""
        if self._task is None:
            self._task = asyncio.create_task(self._run_loop(), name="job-consumer")
            logger.info(
                "Started background JobConsumer (driver=%s)",
                settings.QUEUE_DRIVER,
            )

    async def stop(self) -> None:
        """Signal shutdown and wait for any in-flight job to drain cleanly."""
        self._stop_event.set()
        if self._task is not None:
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        await self._publisher.close()
        logger.info("JobConsumer stopped cleanly")

    async def _handle_policy_ingest(self, envelope: dict[str, Any]) -> None:
        from app.core.database import AsyncSessionFactory

        tenant_id = str(envelope["tenantId"])
        policy_document_id = str(envelope["policyDocumentId"])
        storage_key = str(envelope["storageKey"])

        async with AsyncSessionFactory() as session:
            await update_policy_document_status(
                session=session,
                tenant_id=tenant_id,
                policy_document_id=policy_document_id,
                status="PROCESSING",
                error_message=None,
            )
            await session.commit()

            try:
                async with fetch_document_to_tempfile(storage_key) as temp_path:
                    doc = await parse_document_async(temp_path)
                    chunks = await chunk_document_async(doc)

                embeddings = await embed_documents(
                    [c.contextualized_text for c in chunks]
                )
                await replace_policy_chunks(
                    session=session,
                    tenant_id=tenant_id,
                    policy_document_id=policy_document_id,
                    chunks=chunks,
                    embeddings=embeddings,
                )
                await session.commit()
            except Exception as exc:
                await session.rollback()
                await update_policy_document_status(
                    session=session,
                    tenant_id=tenant_id,
                    policy_document_id=policy_document_id,
                    status="FAILED",
                    error_message=str(exc)[:1000],
                )
                await session.commit()
                raise

    async def _handle_contract_audit(self, envelope: dict[str, Any]) -> None:
        from app.core.database import AsyncSessionFactory

        tenant_id = str(envelope["tenantId"])
        audit_job_id = str(envelope["auditJobId"])
        contract_id = str(envelope["contractId"])
        storage_key = str(envelope["storageKey"])

        async with AsyncSessionFactory() as session:
            await session.execute(
                text(
                    """
                    UPDATE audit_jobs
                    SET status = 'PROCESSING',
                        started_at = NOW(),
                        error_message = NULL,
                        updated_at = NOW()
                    WHERE id = CAST(:audit_job_id AS uuid)
                      AND tenant_id = CAST(:tenant_id AS uuid)
                    """
                ),
                {
                    "audit_job_id": audit_job_id,
                    "tenant_id": tenant_id,
                },
            )
            await session.commit()

            try:
                orchestrator = ContractAuditOrchestrator(
                    session=session,
                    publisher=self._publisher,
                )
                await orchestrator.run(
                    RunAuditRequest(
                        tenant_id=UUID(tenant_id),
                        audit_job_id=UUID(audit_job_id),
                        contract_id=UUID(contract_id),
                        storage_key=storage_key,
                    )
                )
            except Exception as exc:
                await session.rollback()
                error_text = str(exc)[:1000]
                await session.execute(
                    text(
                        """
                        UPDATE audit_jobs
                        SET status = 'FAILED',
                            error_message = :error_message,
                            completed_at = NOW(),
                            updated_at = NOW()
                        WHERE id = CAST(:audit_job_id AS uuid)
                          AND tenant_id = CAST(:tenant_id AS uuid)
                        """
                    ),
                    {
                        "error_message": error_text,
                        "audit_job_id": audit_job_id,
                        "tenant_id": tenant_id,
                    },
                )
                await session.commit()
                await self._publisher.publish(
                    tenant_id=tenant_id,
                    audit_job_id=audit_job_id,
                    stage="FAILED",
                    progress_pct=0,
                    message=f"Audit failed: {error_text}",
                )
                raise

    async def _dispatch_envelope(self, envelope: dict[str, Any]) -> None:
        job_type = envelope.get("type")
        if job_type == "POLICY_INGEST":
            await self._handle_policy_ingest(envelope)
        elif job_type == "CONTRACT_AUDIT":
            await self._handle_contract_audit(envelope)
        else:
            raise ValueError(f"Unsupported job envelope type: {job_type}")

    async def _run_loop(self) -> None:
        if settings.QUEUE_DRIVER == "sqs":
            await self._run_sqs_loop()
        else:
            await self._run_redis_loop()

    async def _run_redis_loop(self) -> None:
        from redis.asyncio import from_url

        client = from_url(settings.REDIS_URL, decode_responses=True)
        try:
            while not self._stop_event.is_set():
                try:
                    item = await client.brpop([REDIS_JOBS_QUEUE_KEY], timeout=5)
                except Exception:
                    logger.warning("Redis BRPOP failed, retrying shortly", exc_info=True)
                    await asyncio.sleep(2)
                    continue

                if item is None:
                    continue

                _, raw_payload = item
                try:
                    envelope = json.loads(raw_payload)
                except json.JSONDecodeError:
                    logger.error("Dropping malformed JSON job payload: %s", raw_payload[:200])
                    await client.lpush(REDIS_JOBS_DLQ_KEY, raw_payload)
                    continue

                attempts = int(envelope.get("_attempts", 0)) + 1
                try:
                    await self._dispatch_envelope(envelope)
                except Exception:
                    logger.exception("Job processing failed (attempt %d/%d)", attempts, MAX_REDIS_RETRIES)
                    if attempts >= MAX_REDIS_RETRIES:
                        envelope["_attempts"] = attempts
                        await client.lpush(REDIS_JOBS_DLQ_KEY, json.dumps(envelope))
                    else:
                        envelope["_attempts"] = attempts
                        await client.lpush(REDIS_JOBS_QUEUE_KEY, json.dumps(envelope))
        finally:
            await client.aclose()

    async def _run_sqs_loop(self) -> None:
        import boto3

        if not settings.SQS_QUEUE_URL:
            logger.error("QUEUE_DRIVER='sqs' but SQS_QUEUE_URL is not configured")
            return

        sqs_client = boto3.client(
            "sqs",
            region_name=settings.AWS_REGION,
            endpoint_url=settings.AWS_ENDPOINT_URL,
        )
        queue_url = settings.SQS_QUEUE_URL

        while not self._stop_event.is_set():
            try:
                response = await asyncio.to_thread(
                    sqs_client.receive_message,
                    QueueUrl=queue_url,
                    MaxNumberOfMessages=1,
                    WaitTimeSeconds=20,
                )
            except Exception:
                logger.warning("SQS receive_message failed, retrying shortly", exc_info=True)
                await asyncio.sleep(2)
                continue

            messages = response.get("Messages", [])
            if not messages:
                continue

            msg = messages[0]
            receipt_handle = msg["ReceiptHandle"]
            raw_body = msg["Body"]

            try:
                envelope = json.loads(raw_body)
                await self._dispatch_envelope(envelope)
                await asyncio.to_thread(
                    sqs_client.delete_message,
                    QueueUrl=queue_url,
                    ReceiptHandle=receipt_handle,
                )
            except Exception:
                logger.exception(
                    "SQS job failed; leaving message unacknowledged for RedrivePolicy DLQ"
                )
