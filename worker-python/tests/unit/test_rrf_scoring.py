"""Dedicated unit tests for Reciprocal Rank Fusion (RRF) rank ordering."""

from app.rag.vector_store import compute_rrf_score


def test_rrf_prefers_overlap_over_single_list_rank_one() -> None:
    # A chunk appearing #2 in dense and #2 in sparse should outrank
    # a chunk appearing #1 in only one modality (with k=60).
    overlapping_score = compute_rrf_score(dense_rank=2, sparse_rank=2, rrf_k=60)
    single_top_score = compute_rrf_score(dense_rank=1, sparse_rank=None, rrf_k=60)

    assert overlapping_score > single_top_score


def test_rrf_rank_ordering_is_strictly_monotonic() -> None:
    candidates = [
        ("chunk_a", compute_rrf_score(dense_rank=5, sparse_rank=None, rrf_k=60)),
        ("chunk_b", compute_rrf_score(dense_rank=1, sparse_rank=3, rrf_k=60)),
        ("chunk_c", compute_rrf_score(dense_rank=2, sparse_rank=None, rrf_k=60)),
        ("chunk_d", compute_rrf_score(dense_rank=1, sparse_rank=1, rrf_k=60)),
    ]

    ordered = [name for name, _ in sorted(candidates, key=lambda x: x[1], reverse=True)]
    assert ordered == ["chunk_d", "chunk_b", "chunk_c", "chunk_a"]
