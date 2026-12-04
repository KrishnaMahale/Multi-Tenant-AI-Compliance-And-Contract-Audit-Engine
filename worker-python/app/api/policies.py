"""Internal policy ingestion and hybrid search API endpoints."""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.security import verify_internal_service_key
from app.ingestion.chunker import chunk_document_async
from app.ingestion.parser import parse_document_async
from app.ingestion.storage_loader import fetch_document_to_tempfile
from app.rag.embeddings import embed_documents
from app.rag.retriever import TenantPolicyRetriever
from app.rag.vector_store import (
    replace_policy_chunks,
    update_policy_document_status,
)
from app.schemas.ingestion import (
    IngestPolicyRequest,
    IngestPolicyResponse,
    PolicySearchHit,
    PolicySearchRequest,
    PolicySearchResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/internal/v1/policies",
    tags=["policies"],
    dependencies=[Depends(verify_internal_service_key)],
)


@router.post("/ingest", response_model=IngestPolicyResponse)
async def ingest_policy(
    payload: IngestPolicyRequest,
    session: AsyncSession = Depends(get_db_session),
) -> IngestPolicyResponse:
    """Parse, chunk, embed, and idempotently index a tenant policy document."""
    tenant_id_str = str(payload.tenant_id)
    policy_id_str = str(payload.policy_document_id)

    await update_policy_document_status(
        session=session,
        tenant_id=tenant_id_str,
        policy_document_id=policy_id_str,
        status="PROCESSING",
        error_message=None,
    )
    await session.commit()

    try:
        async with fetch_document_to_tempfile(payload.storage_key) as temp_path:
            doc = await parse_document_async(temp_path)
            chunks = await chunk_document_async(doc)

        texts_to_embed = [chunk.contextualized_text for chunk in chunks]
        embeddings = await embed_documents(texts_to_embed)

        chunk_count = await replace_policy_chunks(
            session=session,
            tenant_id=tenant_id_str,
            policy_document_id=policy_id_str,
            chunks=chunks,
            embeddings=embeddings,
        )
        await session.commit()

        return IngestPolicyResponse(
            status="INDEXED",
            policy_document_id=payload.policy_document_id,
            chunk_count=chunk_count,
        )
    except Exception as exc:
        await session.rollback()
        logger.exception(
            "Policy ingestion failed for tenant_id=%s policy_document_id=%s",
            tenant_id_str,
            policy_id_str,
        )
        error_text = str(exc)[:1000]
        await update_policy_document_status(
            session=session,
            tenant_id=tenant_id_str,
            policy_document_id=policy_id_str,
            status="FAILED",
            error_message=error_text,
        )
        await session.commit()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "INGESTION_FAILED",
                "message": "Failed to ingest policy document",
                "error": error_text,
            },
        ) from exc


@router.post("/search", response_model=PolicySearchResponse)
async def search_policies(
    payload: PolicySearchRequest,
    session: AsyncSession = Depends(get_db_session),
) -> PolicySearchResponse:
    """Execute tenant-scoped hybrid dense + sparse search over indexed policy chunks."""
    retriever = TenantPolicyRetriever(
        session=session,
        tenant_id=str(payload.tenant_id),
    )
    results = await retriever.retrieve(query=payload.query, top_k=payload.top_k)

    return PolicySearchResponse(
        hits=[
            PolicySearchHit(
                chunk_id=hit.chunk_id,
                policy_document_id=hit.policy_document_id,
                section_path=hit.section_path,
                content=hit.content,
                rrf_score=hit.rrf_score,
                dense_score=hit.dense_score,
                sparse_score=hit.sparse_score,
            )
            for hit in results
        ]
    )
