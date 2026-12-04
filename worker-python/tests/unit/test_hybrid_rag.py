"""Unit tests for RRF score calculation and tenant-isolated query parameterization."""

from collections.abc import Coroutine
from typing import Any, TypeVar
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.ingestion.chunker import ParsedChunk
from app.rag.vector_store import (
    HYBRID_SEARCH_SQL,
    RetrievedPolicyChunk,
    compute_rrf_score,
    format_pgvector_literal,
    hybrid_search,
    replace_policy_chunks,
)

T = TypeVar("T")


def _run_coro(coro: Coroutine[Any, Any, T]) -> T:
    try:
        while True:
            coro.send(None)
    except StopIteration as exc:
        return exc.value


def test_compute_rrf_score_dense_and_sparse() -> None:
    score = compute_rrf_score(dense_rank=1, sparse_rank=1, rrf_k=60)
    assert score == pytest.approx(2.0 / 61.0)


def test_compute_rrf_score_single_modality() -> None:
    dense_only = compute_rrf_score(dense_rank=3, sparse_rank=None, rrf_k=60)
    sparse_only = compute_rrf_score(dense_rank=None, sparse_rank=4, rrf_k=60)
    neither = compute_rrf_score(dense_rank=None, sparse_rank=None, rrf_k=60)

    assert dense_only == pytest.approx(1.0 / 63.0)
    assert sparse_only == pytest.approx(1.0 / 64.0)
    assert neither == 0.0


def test_compute_rrf_score_rejects_non_positive_k() -> None:
    with pytest.raises(ValueError, match="rrf_k must be positive"):
        compute_rrf_score(dense_rank=1, sparse_rank=1, rrf_k=0)


def test_hybrid_search_sql_enforces_tenant_filter_in_both_ctes() -> None:
    assert HYBRID_SEARCH_SQL.count("WHERE tenant_id = CAST(:tenant_id AS uuid)") == 2
    assert ":embedding" in HYBRID_SEARCH_SQL
    assert ":query_text" in HYBRID_SEARCH_SQL
    assert ":rrf_k" in HYBRID_SEARCH_SQL
    assert ":top_k" in HYBRID_SEARCH_SQL


def test_format_pgvector_literal() -> None:
    assert format_pgvector_literal([0.1, -0.25, 0.0]) == "[0.1,-0.25,0.0]"


def test_hybrid_search_passes_tenant_id_parameter() -> None:
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = [
        {
            "chunk_id": "11111111-1111-1111-1111-111111111111",
            "policy_document_id": "22222222-2222-2222-2222-222222222222",
            "section_path": "Data Privacy > Retention",
            "content": "Data must be deleted within 30 days.",
            "rrf_score": 0.03278,
            "dense_score": 0.91,
            "sparse_score": 0.45,
        }
    ]
    mock_session = AsyncMock()
    mock_session.execute.return_value = mock_result

    hits = _run_coro(
        hybrid_search(
            session=mock_session,
            tenant_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            query_text="data retention",
            query_embedding=[0.5, 0.5],
            top_k=5,
            rrf_k=60,
        )
    )

    assert len(hits) == 1
    assert isinstance(hits[0], RetrievedPolicyChunk)
    assert hits[0].section_path == "Data Privacy > Retention"

    call_args = mock_session.execute.call_args
    params = call_args.args[1]
    assert params["tenant_id"] == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    assert params["query_text"] == "data retention"
    assert params["embedding"] == "[0.5,0.5]"
    assert params["top_k"] == 5
    assert params["rrf_k"] == 60


def test_replace_policy_chunks_deletes_then_inserts_and_updates() -> None:
    mock_session = AsyncMock()
    chunks = [
        ParsedChunk(
            chunk_index=0,
            section_path="1. Scope",
            content="All vendors must encrypt PII at rest.",
            contextualized_text="1. Scope\nAll vendors must encrypt PII at rest.",
            page_numbers=[1],
        )
    ]
    embeddings = [[0.1, 0.2, 0.3]]

    count = _run_coro(
        replace_policy_chunks(
            session=mock_session,
            tenant_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            policy_document_id="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            chunks=chunks,
            embeddings=embeddings,
        )
    )

    assert count == 1
    assert mock_session.execute.call_count == 3

    delete_sql = str(mock_session.execute.call_args_list[0].args[0])
    insert_sql = str(mock_session.execute.call_args_list[1].args[0])
    update_sql = str(mock_session.execute.call_args_list[2].args[0])

    assert "DELETE FROM policy_chunks" in delete_sql
    assert "tenant_id = CAST(:tenant_id AS uuid)" in delete_sql
    assert "INSERT INTO policy_chunks" in insert_sql
    assert "UPDATE policy_documents" in update_sql
    assert "status = 'INDEXED'" in update_sql
