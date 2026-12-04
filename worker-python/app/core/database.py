"""Async SQLAlchemy engine, session factory, and pgvector schema initialization."""

from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings

engine: AsyncEngine = create_async_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=10,
)

AsyncSessionFactory: async_sessionmaker[AsyncSession] = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async SQLAlchemy session for FastAPI request dependencies."""
    async with AsyncSessionFactory() as session:
        yield session


async def init_vector_schema() -> None:
    """Ensure pgvector extension, policy_chunks table, and hybrid search indexes exist."""
    embedding_dim = int(settings.EMBEDDING_DIM)

    ddl_statements = [
        "CREATE EXTENSION IF NOT EXISTS vector;",
        f"""
        CREATE TABLE IF NOT EXISTS policy_chunks (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            policy_document_id UUID NOT NULL REFERENCES policy_documents(id) ON DELETE CASCADE,
            chunk_index INTEGER NOT NULL,
            section_path TEXT,
            content TEXT NOT NULL,
            embedding vector({embedding_dim}) NOT NULL,
            tsv tsvector GENERATED ALWAYS AS (
                to_tsvector('english', coalesce(section_path, '') || ' ' || content)
            ) STORED,
            metadata JSONB NOT NULL DEFAULT '{{}}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_policy_chunks_tenant_doc
            ON policy_chunks(tenant_id, policy_document_id);
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_policy_chunks_embedding_hnsw
            ON policy_chunks USING hnsw (embedding vector_cosine_ops);
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_policy_chunks_tsv_gin
            ON policy_chunks USING gin (tsv);
        """,
    ]

    async with engine.begin() as conn:
        for statement in ddl_statements:
            await conn.execute(text(statement))
