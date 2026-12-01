# Backend Application — Campus Lost-and-Found System

## Overview

FastAPI REST API for the Campus Lost-and-Found Retrieval System. It implements the MVP in
`docs/api-design.md`: reports, the item catalog and search, claims with concurrency-safe review,
private claim messages, photo storage on private S3, Resend email notifications and
informational QR pickup cards. QR redemption (`POST /claims/redeem`) is deferred from the MVP and
not implemented.

## Technology Stack

- **Runtime & Language:** Python 3.11+
- **API Framework:** FastAPI
- **Data Validation & Settings:** Pydantic v2 & Pydantic-Settings
- **ORM, Database & Migrations:** SQLAlchemy 2, PostgreSQL (Neon), Alembic
- **Storage:** AWS S3 via boto3, upload type detection with python-magic (libmagic)
- **Email:** Resend
- **Server:** Uvicorn (ASGI)
- **Testing:** Pytest, HTTPX, moto (in-memory S3)

## Application Structure

```text
backend/
├── alembic.ini, alembic/           # Migrations (versions/0001_initial_schema.py is the baseline)
├── app/
│   ├── main.py                     # App, CORS, error handlers, router
│   ├── core/                       # config, database session, Clerk token check, error envelope
│   ├── api/
│   │   ├── deps.py                 # get_current_user, require_admin, require_student
│   │   ├── pagination.py           # page / page_size (max 50)
│   │   └── v1/endpoints/           # auth, users, items, photos, reports, claims, messages, qr, health
│   ├── models/                     # One SQLAlchemy model per table, enums.py for status values
│   ├── schemas/                    # Pydantic request/response models (student vs admin views)
│   └── services/                   # Business logic: reports, items, claims, messages, storage,
│                                   # photos, email, qr, clerk_users
├── tests/                          # pytest suites (test_postgres.py needs TEST_DATABASE_URL)
├── Dockerfile
└── requirements.txt
```

## Getting Started

### Docker Compose (recommended)

From the repository root:

```bash
cp backend/.env.example backend/.env      # fill in Clerk, S3 and Resend values
cp frontend/.env.example frontend/.env
docker compose up --build
```

The backend container runs `alembic upgrade head` and then uvicorn on port 8000. Compose starts a
local PostgreSQL; set `COMPOSE_DATABASE_URL` to use Neon instead.

### Without Docker (venv)

libmagic must be installed (`apt install libmagic1`, `pacman -S file`, `brew install libmagic`).

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                       # then edit
alembic upgrade head                       # create or update the schema
uvicorn app.main:app --reload --host localhost --port 8000
```

- Swagger UI: `http://localhost:8000/api/v1/docs`
- Health: `http://localhost:8000/api/v1/health`

The Vite dev proxy targets `http://localhost:8000`. On machines where `localhost` resolves to
`::1` first, start uvicorn with `--host localhost` or `--host ::1`, or the proxy gets
`ECONNREFUSED` and the frontend sees a 500.

### Database migrations

The app never creates tables at startup. Use Alembic:

```bash
alembic upgrade head                                  # apply
alembic downgrade -1                                  # revert one revision
alembic revision --autogenerate -m "describe change"  # after editing app/models/
```

The baseline revision keeps an existing `users` table, so databases created by the earlier
`create_all` startup code upgrade in place.

### Tests

```bash
pytest
# PostgreSQL-only tests (migrations, constraints, claim approval race). The database is wiped:
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campus_retrieval_test pytest
```

## Configuration

Every setting is listed in `.env.example` and defined in `app/core/config.py`. Secrets (Clerk
secret key, AWS keys, Resend key, `QR_SIGNING_SECRET`) stay server-side and are never sent to the
frontend.

## Authentication and roles

Every protected route depends on `get_current_user` (`app/api/deps.py`), which uses
`get_clerk_user_id` (`app/core/clerk_auth.py`) to verify the `Authorization: Bearer <Clerk session
token>` header. Any failure is a 401 with a fixed message. It checks:

- RS256 signature against Clerk's JWKS (`CLERK_JWKS_URL`, cached for `CLERK_JWKS_CACHE_TTL_SECONDS`)
- `exp` / `nbf` / `iat` (5 s leeway) and `iss` (`CLERK_ISSUER`, or derived from the JWKS URL)
- `azp` must be one of `BACKEND_CORS_ORIGINS`; the CORS list and the accepted token origins are one list

On a Clerk user's first request the local `users` row is created with role `student`, copying the
primary verified email, name and student ID from the Clerk Backend API. If that email equals
`INITIAL_ADMIN_EMAIL`, the row is created as `administrator`. This bootstrap only applies when the
row is created; later role changes are made in the database. Roles are only ever read from the
database, never from the token or Clerk metadata. `require_admin` and `require_student` return 403
for other roles.

## Behaviour notes

- **Errors** use `{"error": {"code", "message", "details?"}}`, including 422 validation errors
  (`details.fields` lists each invalid field).
- **Visibility:** students only see `active` items; other items return 404. `status` and
  `has_pending_claims` filters are admin-only.
- **Reports:** approving a `found` report creates an `active` item and moves the report's photos to
  it in one transaction (same S3 objects). Approving a `missing` report creates nothing.
  `item_reports.category` is an addition to `database-design.md` §5.3, needed because
  `items.category` is NOT NULL.
- **Claims:** every claim state change locks the item row (`SELECT ... FOR UPDATE`) first.
  Approving a claim sets the item to `claimed` and rejects other pending claims with the note
  "Competing claim approved"; a concurrent second approval gets 409. Students never receive
  `review_note`, reviewer IDs or history notes.
- **Item status:** manual transitions are `active -> archived` (pending claims are rejected) and
  `claimed -> resolved` (handover confirmed; the approved claim becomes `closed`). Anything else is 422.
- **Photos:** max 5 MB (413), JPEG/PNG/WebP detected from the bytes (415 otherwise), private
  objects with SSE-S3, 15-minute presigned GET URLs. An upload is deleted from S3 if the database
  write fails.
- **Email:** sent after commit via `BackgroundTasks`. Failures are logged and never affect the
  response. Staff notes and message contents are never included. Without `RESEND_API_KEY`
  emails are only logged.
- **QR:** `GET /claims/{id}/qr` returns a signed, informational reference for approved claims only.
  The admin claim view shows the same `pickup_reference` so staff can match it at the desk.
- **Not built:** rate limiting (security-design.md §7.10 marks thresholds as proposals) and
  `PATCH /users/me` fields beyond first and last name (the schema has no phone column).
