"""FastAPI application factory for worker-python."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.audits import router as audits_router
from app.api.health import router as health_router
from app.api.policies import router as policies_router
from app.core.database import init_vector_schema
from app.workers.job_consumer import JobConsumer


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize pgvector schema and run background JobConsumer until shutdown."""
    await init_vector_schema()
    consumer = JobConsumer()
    consumer.start()
    try:
        yield
    finally:
        await consumer.stop()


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
