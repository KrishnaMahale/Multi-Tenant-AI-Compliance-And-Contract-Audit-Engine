"""FastAPI application factory for worker-python."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.audits import router as audits_router
from app.api.health import router as health_router
from app.api.policies import router as policies_router
from app.core.database import init_vector_schema


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize pgvector extension, tables, and indexes on startup."""
    await init_vector_schema()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    app = FastAPI(
        title="Multi-Tenant AI Compliance Audit Worker",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.include_router(health_router)
    app.include_router(policies_router)
    app.include_router(audits_router)
    return app


app = create_app()
