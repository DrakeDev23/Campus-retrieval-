"""Real FastAPI app for browser end-to-end tests (frontend/e2e). TEST USE ONLY.

What is real: every route, service, Pydantic schema, RBAC/ownership check, rate-limit and
middleware, Alembic migrations, and PostgreSQL (E2E_DATABASE_URL).

What is replaced, and only here:
- Clerk: `Authorization: Bearer test:<clerk_user_id>` is accepted as a verified token for the
  three fixture accounts below. Unknown IDs get 401. The JWT verifier itself is covered by
  tests/test_auth.py.
- S3: moto's in-memory AWS. Resend: emails are recorded, never sent.
- POST /__e2e__/reset: drops all rows and re-creates the fixture accounts and bucket.

This module is not part of the runtime image (backend/Dockerfile copies only app/ and alembic/)
and refuses to start when ENVIRONMENT is staging or production.

    E2E_DATABASE_URL=postgresql://... uvicorn tests.e2e_app:app --port 8765
"""

import os

from alembic import command
from alembic.config import Config
from fastapi import APIRouter, HTTPException, Request
from moto import mock_aws
from sqlalchemy import text

from app.core.config import settings

if settings.ENVIRONMENT.lower() in {"staging", "production", "prod"} or os.environ.get("ENVIRONMENT", "").lower() in {"staging", "production", "prod"}:
    raise RuntimeError("tests.e2e_app is a test harness and must never run in staging or production.")

DATABASE_URL = os.environ.get("E2E_DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("Set E2E_DATABASE_URL to a disposable PostgreSQL database (all rows are deleted).")

BUCKET = "e2e-bucket"
FIXTURE_USERS = {
    "user_e2e_admin": {"email": "desk.e2e@example.test", "role": "administrator", "first_name": "Desk", "last_name": "Staff", "student_id": None},
    "user_e2e_alice": {"email": "alice.e2e@example.test", "role": "student", "first_name": "Alice", "last_name": "Tan", "student_id": "2024000111"},
    "user_e2e_bob": {"email": "bob.e2e@example.test", "role": "student", "first_name": "Bob", "last_name": "Cruz", "student_id": "2024000222"},
}


settings.DATABASE_URL = DATABASE_URL
settings.RATE_LIMIT_ENABLED = os.environ.get("E2E_RATE_LIMIT", "false") == "true"
settings.AWS_S3_BUCKET, settings.AWS_REGION, settings.AWS_S3_ENDPOINT_URL = BUCKET, "us-east-1", ""
settings.AWS_ACCESS_KEY_ID = settings.AWS_SECRET_ACCESS_KEY = "testing"
settings.RESEND_API_KEY = ""

_aws = mock_aws()
_aws.start()

from app.core import database  # noqa: E402
from app.core.clerk_auth import get_clerk_user_id  # noqa: E402
from app.main import app  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services import email as notifications  # noqa: E402
from app.services import storage  # noqa: E402

database.engine = database.make_engine(DATABASE_URL)
database.SessionLocal.configure(bind=database.engine)

SENT_EMAILS: list[dict] = []


def _record_email(message) -> bool:
    SENT_EMAILS.append({"to": message.to, "subject": message.subject})
    return True


notifications.deliver = _record_email


def _test_clerk_user_id(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    clerk_id = header.removeprefix("Bearer test:") if header.startswith("Bearer test:") else ""
    if clerk_id not in FIXTURE_USERS:
        raise HTTPException(401, "Authentication is required.", headers={"WWW-Authenticate": "Bearer"})
    return clerk_id


app.dependency_overrides[get_clerk_user_id] = _test_clerk_user_id


def _migrate() -> None:
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg = Config(os.path.join(backend_dir, "alembic.ini"))
    cfg.attributes["database_url"] = DATABASE_URL
    command.upgrade(cfg, "head")


def reset() -> None:
    with database.engine.begin() as conn:
        conn.execute(text("TRUNCATE claim_status_history, claim_messages, claims, item_photos, item_reports, items, users CASCADE"))
    with database.SessionLocal() as db:
        db.add_all(User(clerk_user_id=cid, **fields) for cid, fields in FIXTURE_USERS.items())
        db.commit()
    storage.reset_s3_client()
    client = storage.get_s3_client()
    if BUCKET not in {b["Name"] for b in client.list_buckets().get("Buckets", [])}:
        client.create_bucket(Bucket=BUCKET)
    SENT_EMAILS.clear()


router = APIRouter(prefix="/__e2e__", include_in_schema=False)


@router.post("/reset")
def reset_endpoint():
    reset()
    return {"status": "reset"}


@router.get("/emails")
def emails_endpoint():
    return SENT_EMAILS


app.include_router(router)
_migrate()
reset()
