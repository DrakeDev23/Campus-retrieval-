# Backend Application — Campus Lost-and-Found System

## Overview

FastAPI REST API for the Campus Lost-and-Found Retrieval System. It implements the MVP in
`docs/api-design.md`: reports, the item catalog and search, claims with concurrency-safe review,
private claim messages, photo storage in a private Supabase Storage bucket, Resend email notifications and
informational QR pickup cards. QR redemption (`POST /claims/redeem`) is deferred from the MVP and
not implemented.

## Technology Stack

- **Runtime & Language:** Python 3.12 (Docker image); 3.11+ supported
- **API Framework:** FastAPI
- **Data Validation & Settings:** Pydantic v2 & Pydantic-Settings
- **ORM, Database & Migrations:** SQLAlchemy 2, PostgreSQL (Neon), Alembic
- **Storage:** Supabase Storage (REST API over httpx, service role key kept on the server), upload type detection with python-magic (libmagic), image decoding and re-encoding with Pillow
- **Email:** Resend
- **Server:** Uvicorn (ASGI)
- **Testing & linting:** Pytest, HTTPX, an in-memory Supabase Storage fake (`tests/fake_supabase.py`), Ruff

## Application Structure

```text
backend/
├── alembic.ini, alembic/           # Migrations (versions/0001_initial_schema.py is the baseline)
├── app/
│   ├── main.py                     # App, startup config check, logging, CORS, middleware, router
│   ├── maintenance.py              # `python -m app.maintenance purge-photos` (retention)
│   ├── core/                       # config, database, Clerk token check, errors, rate limit,
│   │                               # request-ID/security-header middleware, logging
│   ├── api/
│   │   ├── deps.py                 # get_current_user, require_admin, require_student
│   │   ├── pagination.py           # page / page_size (max 50)
│   │   └── v1/endpoints/           # auth, users, items, photos, reports, claims, messages, qr, health
│   ├── models/                     # One SQLAlchemy model per table, enums.py for status values
│   ├── schemas/                    # Pydantic request/response models (student vs admin views)
│   └── services/                   # Business logic: reports, items, claims, messages, storage,
│                                   # photos, email, qr, clerk_users, accounts
├── tests/                          # pytest suites; e2e_app.py is the browser-test server
├── Dockerfile                      # `runtime` (default) and `test` targets
├── docker-entrypoint.sh            # migrations (optional) + uvicorn with proxy headers
├── requirements.txt                # runtime dependencies only
└── requirements-dev.txt            # + pytest, anyio, moto, ruff
```

## Getting Started

### Docker Compose (recommended)

From the repository root:

```bash
cp backend/.env.example backend/.env      # fill in Clerk, Supabase and Resend values
cp frontend/.env.example frontend/.env
docker compose up --build
```
**Photos without Supabase (development).** Set `STORAGE_BACKEND=local` in `backend/.env`. Photos are then saved on
disk (`LOCAL_STORAGE_DIR`, in Docker the `photo-data` volume) and shown through short-lived signed links served by
the backend, so they stay as private as in the Supabase bucket. Staging and production refuse to start with it.
Without either Supabase settings or local mode, photo uploads answer 503 with "Photo storage is not set up", and
reports without a photo still work.


The backend container runs `alembic upgrade head` and then uvicorn on port 8000, with
`ENVIRONMENT=development`. Compose starts a local PostgreSQL; set `COMPOSE_DATABASE_URL` to use
Neon instead.

### Without Docker (venv)

libmagic must be installed (`apt install libmagic1`, `pacman -S file`, `brew install libmagic`).

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt          # runtime + test/lint tools
cp .env.example .env                       # then edit
alembic upgrade head                       # create or update the schema
uvicorn app.main:app --reload --host localhost --port 8000
```

- Swagger UI (development only): `http://localhost:8000/api/v1/docs`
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

Concurrent `alembic upgrade head` runs (several containers starting at once) are serialized by a
PostgreSQL advisory lock in `alembic/env.py`.

### Tests and lint

```bash
ruff check .
pytest
# PostgreSQL-only tests (migrations, the advisory lock, constraints, claim approval race).
# The database is wiped:
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/campus_retrieval_test pytest
DATABASE_URL=$TEST_DATABASE_URL alembic upgrade head && DATABASE_URL=$TEST_DATABASE_URL alembic check
```

`alembic/env.py` imports `app.models`, so `alembic check` and `alembic revision --autogenerate`
see every table from a fresh process. `tests/test_postgres.py::test_alembic_check_cli_passes_from_a_fresh_process`
runs the real CLI to keep it that way.

In Docker, on the same Python as production: `docker build --target test -t campus-api-test . &&
docker run --rm -e TEST_DATABASE_URL=... campus-api-test`.

`tests/e2e_app.py` is the server for the frontend's Playwright tests (`frontend/README.md`). It
replaces Clerk with fixture tokens and Supabase Storage with an in-memory fake, refuses to start in staging or production,
and is not copied into the runtime image.

## Configuration

Every setting is listed in `.env.example` and defined in `app/core/config.py`. Secrets (Clerk
secret key, Supabase service role key, Resend key, `SUPABASE_SERVICE_ROLE_KEY`, `QR_SIGNING_SECRET`, `PICKUP_PIN_SECRET`) stay server-side and are never sent to the
frontend.

With `ENVIRONMENT=staging` or `production` the app refuses to start unless:

- `DEBUG=false` and `RATE_LIMIT_ENABLED=true`;
- `QR_SIGNING_SECRET` and `PICKUP_PIN_SECRET` are each at least 32 characters, not the default, and different from each other (`PICKUP_PIN_SECRET_ID` and `PICKUP_PIN_PREVIOUS_SECRETS` support rotation, see `docs/security-design.md` §12);
- `CLERK_JWKS_URL` is https and `CLERK_SECRET_KEY` is set; production needs `sk_live_` and a
  JWKS URL that is not a `*.clerk.accounts.dev` development instance (staging may use test keys);
- every `BACKEND_CORS_ORIGINS` entry is an https origin that is not localhost or `*`;
- `DATABASE_URL` is PostgreSQL, not localhost or the default, and not `postgres/postgres`;
- `SUPABASE_URL` is the https project origin (not localhost, no path), `SUPABASE_SERVICE_ROLE_KEY` is a secret key (`sb_secret_...` or a legacy JWT with role `service_role`; a publishable or anon key is refused), `SUPABASE_STORAGE_BUCKET` is a valid name, and the signed URL TTL (`PRESIGNED_URL_TTL_SECONDS`) is 60–3600 s;
- `RESEND_API_KEY` is set and `EMAIL_FROM` uses a real (non-`example.*`) domain.

The error lists every problem by setting name and never prints the values. In those
environments `/api/v1/docs`, `/redoc` and `/openapi.json` are disabled and responses carry
`Strict-Transport-Security`.

## Deployment

The runtime image (`docker build ./backend`) contains only `app/`, `alembic/` and runtime
dependencies, runs as uid 10001, and defaults to `ENVIRONMENT=production`.
`docker-entrypoint.sh`:

- runs `alembic upgrade head` first unless `RUN_MIGRATIONS=false`. Production compose uses a
  separate `migrate` job and sets it to false;
- starts uvicorn with `--proxy-headers --forwarded-allow-ips "$FORWARDED_ALLOW_IPS"` (default
  `127.0.0.1`). Set it to the reverse proxy's address, or `*` only when the API port is reachable
  solely from the proxy, as in `docker-compose.prod.yml`; otherwise clients can spoof
  `X-Forwarded-For` and evade rate limits. On Render the application ignores this address; see
  `TRUSTED_CLIENT_IP_HEADER` in `docs/security-design.md` 20.8;
- logs to stdout. App logs (including one access line per request with request ID, method, path,
  status and duration, never query strings) use `LOG_LEVEL`.

Health: `/api/v1/health` (liveness, no dependencies) and `/api/v1/health/ready` (503 if the
database does not answer). The image's `HEALTHCHECK` uses the readiness endpoint.

Retention: schedule `python -m app.maintenance purge-photos --execute` daily (cron, a platform
scheduler, or `docker compose -f docker-compose.prod.yml run --rm retention`). Without
`--execute` it only reports what it would delete.

## Authentication and roles

Every protected route depends on `get_current_user` (`app/api/deps.py`), which uses
`get_clerk_user_id` (`app/core/clerk_auth.py`) to verify the `Authorization: Bearer <Clerk session
token>` header. Any failure is a 401 with a fixed message. It checks:

- RS256 signature against Clerk's JWKS (`CLERK_JWKS_URL`, cached for `CLERK_JWKS_CACHE_TTL_SECONDS`)
- `exp` / `nbf` / `iat` (5 s leeway) and `iss` (`CLERK_ISSUER`, or derived from the JWKS URL)
- `azp` must be one of `BACKEND_CORS_ORIGINS`; the CORS list and the accepted token origins are one list

On a Clerk user's first request the local `users` row is created with role `student`, copying the
primary verified email, name and student ID from the Clerk Backend API. If that email has
a pending, unexpired administrator invitation, the row is created as `administrator`. Invitations
come from the Administrators page or, for the first administrator, from
`python -m app.cli create-admin --email <email>` (in Docker:
`docker compose exec backend python -m app.cli create-admin --email <email>`). To withdraw an unused invitation:
`python -m app.cli revoke-admin-invite --id <invitation_uuid>`. Roles are only ever read from the
database, never from the token or Clerk metadata. `require_admin` and `require_student` return 403
for other roles.

## Behaviour notes

- **Errors** use `{"error": {"code", "message", "details?"}}`, including 422 validation errors
  (`details.fields` lists each invalid field).
- **Visibility:** students only see `active` items; other items return 404. `status` and
  `has_pending_claims` filters are admin-only.
- **Reports:** approving a `found` report creates an `active` item and moves the report's photos to
  it in one transaction (same storage objects). Approving a `missing` report creates nothing.
  `item_reports.category` is an addition to `database-design.md` §5.3, needed because
  `items.category` is NOT NULL.
- **Claims:** every claim state change locks the item row (`SELECT ... FOR UPDATE`) first.
  Approving a claim sets the item to `claimed` and rejects other pending claims with the note
  "Competing claim approved"; a concurrent second approval gets 409. Students never receive
  `review_note`, reviewer IDs or history notes.
- **Item status:** manual transitions are `active -> archived` (pending claims are rejected),
  `claimed -> resolved` (manual handover, the fallback when the QR cannot be scanned: needs `id_verified: true` and a `note` with the reason; the approved claim becomes `closed`, any open QR is revoked) and
  `claimed -> active` (not collected: the approved claim becomes `rejected`, the claimant is
  emailed, and the item can be claimed again). Anything else is 422.
- **Messages:** threads on `withdrawn` or `closed` claims accept no new messages (409). An
  administrator's message emails the claimant without the message text.
- **Privacy shield:** items whose category is an ID, wallet, card or document category
  (`items.is_sensitive`) never return photos to students, and 9–10 digit numbers in their text are
  replaced with `[hidden]`. Students' keyword search does not match their free text.
- **Accounts:** `PATCH /users/{id}/status` (admin) deactivates or reactivates an account and
  withdraws its pending claims and reports. `DELETE /users/me` (student) anonymises the local
  record, then deletes the Clerk identity through the Clerk Backend API (best effort: a failure is
  logged and does not fail the request). Needs `CLERK_SECRET_KEY`.
- **Photos:** max 5 MB (413), JPEG/PNG/WebP detected from the bytes (415 otherwise), private
  bucket objects (never overwritten), 15-minute signed URLs. An upload is deleted from storage if the database
  write fails. Storage down: uploads answer 503 and save nothing, catalog lists still load without photos.
  `python -m app.maintenance check-storage` proves the bucket is private and the key works (see `docs/release-runbook.md`).
- **Email:** sent after commit via `BackgroundTasks`, retried up to `EMAIL_MAX_ATTEMPTS` times.
  Failures are logged (subject only, never the recipient) and never affect the response. Staff
  notes and message contents are never included. Without `RESEND_API_KEY` emails are only
  logged. There is no persistent queue: messages are lost if every attempt fails or the process
  stops first.
- **QR:** `GET /claims/{id}/qr` returns a signed, informational reference for approved claims only.
  The admin claim view shows the same `pickup_reference` so staff can match it at the desk.
- **Rate limiting:** per user for search, claims, messages, reports and uploads, and per client
  address for the whole API (429 with `Retry-After`). Counters are in process memory, so each
  worker and replica counts separately. Requests whose `Content-Length` exceeds the upload limit
  are rejected with 413 before parsing.
- **Not built:** `PATCH /users/me` fields beyond first and last name (the schema has no phone
  column).
