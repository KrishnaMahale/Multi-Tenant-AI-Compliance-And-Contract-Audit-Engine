"""Explicit SQLAlchemy + pgvector repository with tenant-isolated RRF hybrid search."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import TYPE_CHECKING

from sqlalchemy import text

from app.ingestion.chunker import ParsedChunk

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession


@dataclass(frozen=True)
class RetrievedPolicyChunk:
    """Ranked policy chunk returned from hybrid dense + sparse RRF search."""

    chunk_id: str
    policy_document_id: str
    section_path: str | None
    content: str
    rrf_score: float
    dense_score: float
    sparse_score: float


HYBRID_SEARCH_SQL = """
WITH dense AS (
    SELECT
        id,
        policy_document_id,
        section_path,
        content,
        (1.0 - (embedding <=> CAST(:embedding AS vector))) AS dense_score,
        ROW_NUMBER() OVER (ORDER BY embedding <=> CAST(:embedding AS vector) ASC) AS dense_rank
    FROM policy_chunks
    WHERE tenant_id = CAST(:tenant_id AS uuid)
    ORDER BY embedding <=> CAST(:embedding AS vector) ASC
    LIMIT 25
),
sparse AS (
    SELECT
        id,
        policy_document_id,
        section_path,
        content,
        ts_rank_cd(tsv, plainto_tsquery('english', :query_text)) AS sparse_score,
        ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(tsv, plainto_tsquery('english', :query_text)) DESC
        ) AS sparse_rank
    FROM policy_chunks
    WHERE tenant_id = CAST(:tenant_id AS uuid)
      AND tsv @@ plainto_tsquery('english', :query_text)
    ORDER BY sparse_score DESC
    LIMIT 25
)
SELECT
    COALESCE(dense.id, sparse.id)::text AS chunk_id,
    COALESCE(dense.policy_document_id, sparse.policy_document_id)::text AS policy_document_id,
    COALESCE(dense.section_path, sparse.section_path) AS section_path,
    COALESCE(dense.content, sparse.content) AS content,
    (
        COALESCE(1.0 / (:rrf_k + dense.dense_rank), 0.0)
        + COALESCE(1.0 / (:rrf_k + sparse.sparse_rank), 0.0)
    )::float8 AS rrf_score,
    COALESCE(dense.dense_score, 0.0)::float8 AS dense_score,
    COALESCE(sparse.sparse_score, 0.0)::float8 AS sparse_score
FROM dense
FULL OUTER JOIN sparse ON dense.id = sparse.id
ORDER BY rrf_score DESC
LIMIT :top_k;
"""


def compute_rrf_score(
    dense_rank: int | None,
    sparse_rank: int | None,
    rrf_k: int = 60,
) -> float:
    """Compute Reciprocal Rank Fusion score from optional 1-based dense and sparse ranks."""
    if rrf_k <= 0:
        raise ValueError("rrf_k must be positive")

    dense_term = (1.0 / (rrf_k + dense_rank)) if dense_rank is not None else 0.0
    sparse_term = (1.0 / (rrf_k + sparse_rank)) if sparse_rank is not None else 0.0
    return dense_term + sparse_term


def format_pgvector_literal(embedding: list[float]) -> str:
    """Format a float list as a pgvector literal string."""
    return "[" + ",".join(str(float(val)) for val in embedding) + "]"


async def update_policy_document_status(
    session: AsyncSession,
    tenant_id: str,
    policy_document_id: str,
    status: str,
    error_message: str | None = None,
) -> None:
    """Update policy_documents.status and error_message scoped to tenant_id."""
    await session.execute(
        text(
            """
            UPDATE policy_documents
            SET status = :status,
                error_message = :error_message,
                updated_at = NOW()
            WHERE id = CAST(:policy_document_id AS uuid)
              AND tenant_id = CAST(:tenant_id AS uuid)
            """
        ),
        {
            "status": status,
            "error_message": error_message,
            "policy_document_id": policy_document_id,
            "tenant_id": tenant_id,
        },
    )


async def replace_policy_chunks(
    session: AsyncSession,
    tenant_id: str,
    policy_document_id: str,
    chunks: list[ParsedChunk],
    embeddings: list[list[float]],
) -> int:
    """Transactionally replace chunks for (tenant_id, policy_document_id) and mark INDEXED."""
    if len(chunks) != len(embeddings):
        raise ValueError("chunks and embeddings must have identical length")

    await session.execute(
        text(
            """
            DELETE FROM policy_chunks
            WHERE tenant_id = CAST(:tenant_id AS uuid)
              AND policy_document_id = CAST(:policy_document_id AS uuid)
            """
        ),
        {
            "tenant_id": tenant_id,
            "policy_document_id": policy_document_id,
        },
    )

    if chunks:
        insert_sql = text(
            """
            INSERT INTO policy_chunks (
                tenant_id,
                policy_document_id,
                chunk_index,
                section_path,
                content,
                embedding,
                metadata
            )
            VALUES (
                CAST(:tenant_id AS uuid),
                CAST(:policy_document_id AS uuid),
                :chunk_index,
                :section_path,
                :content,
                CAST(:embedding AS vector),
                CAST(:metadata AS jsonb)
            )
            """
        )

        rows = [
            {
                "tenant_id": tenant_id,
                "policy_document_id": policy_document_id,
                "chunk_index": chunk.chunk_index,
                "section_path": chunk.section_path,
                "content": chunk.content,
                "embedding": format_pgvector_literal(embedding),
                "metadata": json.dumps({"page_numbers": chunk.page_numbers}),
            }
            for chunk, embedding in zip(chunks, embeddings, strict=True)
        ]
        await session.execute(insert_sql, rows)

    await session.execute(
        text(
            """
            UPDATE policy_documents
            SET status = 'INDEXED',
                chunk_count = :chunk_count,
                error_message = NULL,
                updated_at = NOW()
            WHERE id = CAST(:policy_document_id AS uuid)
              AND tenant_id = CAST(:tenant_id AS uuid)
            """
        ),
        {
            "chunk_count": len(chunks),
            "policy_document_id": policy_document_id,
            "tenant_id": tenant_id,
        },
    )

    return len(chunks)


async def hybrid_search(
    session: AsyncSession,
    tenant_id: str,
    query_text: str,
    query_embedding: list[float],
    top_k: int = 8,
    rrf_k: int = 60,
) -> list[RetrievedPolicyChunk]:
    """Execute tenant-scoped dense + sparse hybrid search fused via Reciprocal Rank Fusion."""
    result = await session.execute(
        text(HYBRID_SEARCH_SQL),
        {
            "tenant_id": tenant_id,
            "query_text": query_text,
            "embedding": format_pgvector_literal(query_embedding),
            "top_k": top_k,
            "rrf_k": rrf_k,
        },
    )

    rows = result.mappings().all()
    return [
        RetrievedPolicyChunk(
            chunk_id=str(row["chunk_id"]),
            policy_document_id=str(row["policy_document_id"]),
            section_path=row["section_path"],
            content=str(row["content"]),
            rrf_score=float(row["rrf_score"]),
            dense_score=float(row["dense_score"]),
            sparse_score=float(row["sparse_score"]),
        )
        for row in rows
    ]
