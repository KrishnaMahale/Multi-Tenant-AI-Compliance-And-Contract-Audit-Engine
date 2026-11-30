"""FastAPI application factory for worker-python."""

from fastapi import FastAPI

from app.api.health import router as health_router


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    app = FastAPI(
        title="Multi-Tenant AI Compliance Audit Worker",
        version="0.1.0",
    )
    app.include_router(health_router)
    return app


app = create_app()
