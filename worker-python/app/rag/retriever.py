"""High-level tenant-isolated policy retriever combining embeddings and hybrid search."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.rag.embeddings import embed_query
from app.rag.vector_store import RetrievedPolicyChunk, hybrid_search


class TenantPolicyRetriever:
    """Retrieves relevant policy chunks strictly scoped to a single tenant."""

    def __init__(self, session: AsyncSession, tenant_id: str) -> None:
        self._session = session
        self._tenant_id = tenant_id

    async def retrieve(
        self, query: str, top_k: int = 6
    ) -> list[RetrievedPolicyChunk]:
        """Embed the query and return top_k RRF-ranked policy chunks for the tenant."""
        query_embedding = await embed_query(query)
        return await hybrid_search(
            session=self._session,
            tenant_id=self._tenant_id,
            query_text=query,
            query_embedding=query_embedding,
            top_k=top_k,
        )
