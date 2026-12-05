"""Redis Pub/Sub progress publisher for real-time SSE audit streaming."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from app.core.config import settings

if TYPE_CHECKING:
    from redis.asyncio import Redis

logger = logging.getLogger(__name__)

SNAPSHOT_TTL_SECONDS = 3600


def build_progress_channel(tenant_id: str, audit_job_id: str) -> str:
    """Return the tenant-scoped Redis Pub/Sub channel name."""
    return f"audit:progress:{tenant_id}:{audit_job_id}"


def build_snapshot_key(tenant_id: str, audit_job_id: str) -> str:
    """Return the Redis key storing the latest progress snapshot."""
    return f"audit:progress:snapshot:{tenant_id}:{audit_job_id}"


class AuditProgressPublisher:
    """Publishes structured audit progress events to Redis Pub/Sub and snapshot cache."""

    def __init__(self, redis_client: Redis | None = None) -> None:
        self._client = redis_client

    def _get_client(self) -> Redis:
        if self._client is None:
            from redis.asyncio import from_url

            self._client = from_url(settings.REDIS_URL, decode_responses=True)
        return self._client

    async def publish(
        self,
        tenant_id: str,
        audit_job_id: str,
        stage: str,
        progress_pct: int,
        message: str,
    ) -> None:
        """Publish a progress event and store the latest snapshot with a 1-hour TTL."""
        payload: dict[str, Any] = {
            "audit_job_id": audit_job_id,
            "stage": stage,
            "progress_pct": progress_pct,
            "message": message,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        serialized = json.dumps(payload)
        channel = build_progress_channel(tenant_id, audit_job_id)
        snapshot_key = build_snapshot_key(tenant_id, audit_job_id)

        try:
            client = self._get_client()
            await client.setex(snapshot_key, SNAPSHOT_TTL_SECONDS, serialized)
            await client.publish(channel, serialized)
        except Exception:
            logger.warning(
                "Failed to publish audit progress event for tenant_id=%s audit_job_id=%s stage=%s",
                tenant_id,
                audit_job_id,
                stage,
                exc_info=True,
            )

    async def close(self) -> None:
        """Close the underlying Redis client if initialized."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None
