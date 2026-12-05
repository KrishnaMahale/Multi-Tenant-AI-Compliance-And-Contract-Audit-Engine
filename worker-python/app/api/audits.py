"""Internal audit execution endpoint."""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.chains.audit_chain import ContractAuditOrchestrator
from app.core.database import get_db_session
from app.core.events import AuditProgressPublisher
from app.core.security import verify_internal_service_key
from app.schemas.audit_contract import RunAuditRequest, RunAuditResponse

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/internal/v1/audits",
    tags=["audits"],
    dependencies=[Depends(verify_internal_service_key)],
)


@router.post("/run", response_model=RunAuditResponse)
async def run_audit(
    payload: RunAuditRequest,
    session: AsyncSession = Depends(get_db_session),
) -> RunAuditResponse:
    """Mark audit job PROCESSING, run parallel compliance audit, or mark FAILED on error."""
    tenant_id_str = str(payload.tenant_id)
    audit_job_id_str = str(payload.audit_job_id)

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
            "audit_job_id": audit_job_id_str,
            "tenant_id": tenant_id_str,
        },
    )
    await session.commit()

    publisher = AuditProgressPublisher()
    try:
        orchestrator = ContractAuditOrchestrator(
            session=session,
            publisher=publisher,
        )
        return await orchestrator.run(payload)
    except Exception as exc:
        await session.rollback()
        logger.exception(
            "Audit execution failed for tenant_id=%s audit_job_id=%s",
            tenant_id_str,
            audit_job_id_str,
        )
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
                "audit_job_id": audit_job_id_str,
                "tenant_id": tenant_id_str,
            },
        )
        await session.commit()

        await publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="FAILED",
            progress_pct=0,
            message=f"Audit failed: {error_text}",
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "AUDIT_EXECUTION_FAILED",
                "message": "Contract audit execution failed",
                "error": error_text,
            },
        ) from exc
    finally:
        await publisher.close()
