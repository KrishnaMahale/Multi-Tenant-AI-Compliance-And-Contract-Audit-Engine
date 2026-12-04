"""Internal service-to-service authentication dependency."""

import hmac

from fastapi import Header, HTTPException, status

from app.core.config import settings


async def verify_internal_service_key(
    x_internal_service_key: str | None = Header(
        default=None, alias="X-Internal-Service-Key"
    ),
) -> None:
    """Validate the X-Internal-Service-Key header using constant-time comparison."""
    if not x_internal_service_key or not hmac.compare_digest(
        x_internal_service_key, settings.INTERNAL_SERVICE_SECRET
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service key",
        )
