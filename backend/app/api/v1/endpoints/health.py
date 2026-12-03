import logging
import threading
from datetime import datetime, timezone

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core import database

logger = logging.getLogger(__name__)

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    version: str
    environment: str
    timestamp: datetime


@router.get("/health", response_model=HealthResponse, tags=["Health"])
def get_health() -> HealthResponse:
    """
    Service health-check endpoint.
    Returns the current runtime status, application version, and environment.
    """
    return HealthResponse(
        status="healthy",
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
    )


def check_database() -> None:
    """Raises if the database does not answer `SELECT 1`. Reads database.engine at call time."""
    with database.engine.connect() as conn:
        conn.execute(text("SELECT 1"))


_probe_lock = threading.Lock()


def _database_ready(timeout: float) -> bool:
    """Run check_database with a deadline. A hung database (no TCP reset) would otherwise block
    the request until the proxy times out. Only one probe runs at a time, so repeated probes
    during an outage cannot pile up threads; a probe that is still stuck counts as not ready."""
    if not _probe_lock.acquire(blocking=False):
        return False
    result: dict[str, bool] = {}

    def run() -> None:
        try:
            check_database()
            result["ok"] = True
        except Exception:
            logger.exception("Readiness check failed")
        finally:
            _probe_lock.release()

    worker = threading.Thread(target=run, name="readiness-probe", daemon=True)
    worker.start()
    worker.join(timeout)
    if worker.is_alive():
        logger.error("Readiness check timed out after %.1fs", timeout)
        return False
    return result.get("ok", False)


@router.get("/health/ready", tags=["Health"])
def get_readiness():
    """Readiness probe: 200 only if the database answers within READINESS_TIMEOUT_SECONDS."""
    if not _database_ready(settings.READINESS_TIMEOUT_SECONDS):
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ready"}
