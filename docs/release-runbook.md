# Release runbook (v1.0.0-rc.1)

Everything an operator needs to take the release candidate from a clean checkout to a verified staging environment and then to production. Nothing in this repository deploys by itself. Each step below is run by a person.

Related: `backend/.env.production.example` (every variable), `docs/security-design.md` section 9.6 (storage secrets) and section 12.6 (pickup PIN secrets), `docs/api-design.md` section 19 (PIN handover).

## 1. What is being released

| Part | Technology | Where it runs |
|---|---|---|
| Web app | React build served by nginx (`frontend/Dockerfile`, port 8080) | container |
| API | FastAPI on **Python 3.12** (`backend/Dockerfile`), **one instance only** | container |
| Database | PostgreSQL (Neon) | external |
| Photos | **Supabase Storage**, one private bucket | external |
| Identity | Clerk (production instance for production) | external |
| E-mail | Resend (verified sending domain) | external |

AWS S3 is no longer used or required: there is no AWS variable, no `boto3` dependency and no AWS account involved.

Constraints that must hold in every deployed environment:
- Run exactly one API container (`WEB_CONCURRENCY=1`). Queued e-mails are lost if the process stops, and rate-limit counters are in process memory unless `RATE_LIMIT_BACKEND=database`.
- TLS is provided by the platform in front of nginx (nginx serves plain HTTP on 8080 and sends the HSTS header, which the platform must pass through).
- Migrations (`alembic upgrade head`) run once, before the new API starts, over a **direct** (non-pooled) database connection.

## 2. Environment and secrets

Real values live only in the platform's secret store or in `backend/.env.production` (gitignored). Never commit them. The API refuses to start in `staging` or `production` unless every value below is valid, and the error lists setting names only.

| Variable | Staging | Production | Notes |
|---|---|---|---|
| `ENVIRONMENT` | `staging` | `production` | |
| `DEBUG` | `false` | `false` | |
| `DATABASE_URL` | staging database | production database | `sslmode=require`; direct host for migrations and backups |
| `BACKEND_CORS_ORIGINS` | `["https://<staging origin>"]` | `["https://<public origin>"]` | Exact origin. Also the Clerk token `azp` allow-list: a mismatch makes every sign-in return 401 |
| `FRONTEND_BASE_URL` | same origin | same origin | Used in administrator invitation e-mails |
| `CLERK_JWKS_URL`, `CLERK_SECRET_KEY` | test instance (`sk_test_`) allowed | production instance, `sk_live_` | |
| `SUPABASE_URL` | staging project | production project | `https://<project-ref>.supabase.co`, no path |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key of the staging project | secret key of the production project | **Server only.** `sb_secret_...` or legacy `service_role` JWT. Publishable/anon keys are refused |
| `SUPABASE_STORAGE_BUCKET` | `campus-lost-and-found` | `campus-lost-and-found` | Private bucket, see section 3 |
| `RESEND_API_KEY`, `EMAIL_FROM` | | | Sender domain verified (SPF, DKIM) |
| `QR_SIGNING_SECRET` | random 48+ chars | different random 48+ chars | `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `PICKUP_PIN_SECRET` | random 48+ chars | different random 48+ chars | Must differ from `QR_SIGNING_SECRET`. Rotation: `docs/security-design.md` 12.6 |
| `RATE_LIMIT_ENABLED` | `true` | `true` | |
| `RATE_LIMIT_IP_PER_MINUTE` | `3000` | `3000` | An existing file may still say `240`, which a campus network behind one address reaches quickly. Raise it with this release |
| `RATE_LIMIT_BACKEND` | `memory` | `memory` | `database` when running more than one worker or replica |
| `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | `10`, `10` | `10`, `10` | (size + overflow) x workers must stay below the database connection limit |
| `WEB_CONCURRENCY` | `1` | `1` | |

Use separate secrets for staging and production. A secret that has been pasted into chat, a ticket or a log is burned: generate a new one.

Frontend build arguments (public values only): `VITE_CLERK_PUBLISHABLE_KEY` (`pk_live_...` in production, `pk_test_...` allowed for staging with `BUILD_MODE=staging`) and `VITE_API_BASE_URL=/api/v1`. The build refuses any `VITE_*` variable that looks like a secret, including `SERVICE_ROLE` names and `sb_secret_` values, and `node scripts/check-bundle.mjs dist` scans the finished bundle for them.

## 3. Supabase Storage setup (once per environment)

Create one Supabase project per environment, used only for this system. The service role key has full access to every bucket in its project.

1. Dashboard, Storage, **New bucket**: name `campus-lost-and-found` (or your `SUPABASE_STORAGE_BUCKET`), **Public bucket: off**, file size limit 5 MB, allowed MIME types `image/jpeg, image/png, image/webp`.
2. Do **not** add any storage policy. With no policy on `storage.objects`, nobody except the service role can read or write, and browsers get photos only through signed URLs from the API.
3. Dashboard, Project Settings, API Keys: copy the project URL and the **secret** key into the backend environment only.
4. The web CSP already allows `https://*.supabase.co` for images; for another storage host edit `frontend/scripts/csp.mjs`.
5. With the API environment loaded, prove the bucket works and is private:

```bash
docker compose -f docker-compose.prod.yml --profile ops run --rm api python -m app.maintenance check-storage
```

Expected output (any FAIL means do not go live):

```
PASS  bucket exists
PASS  bucket is private
PASS  upload with service role key
PASS  signed URL returns the uploaded bytes
PASS  object URL without a signature is refused
PASS  public URL is refused
PASS  deleted object is no longer served
```

The check uploads one tiny image under `healthcheck/` and always deletes it. This command has been tested against an in-memory Supabase only. **Its first run against a real project happens on staging**, and its result must be recorded in the acceptance sign-off.

Costs and limits to know: the free Supabase plan pauses inactive projects and limits storage and egress. Check the plan limits against expected photo volume (5 MB cap per photo, 8 photos per report or item) before launch. A paused project makes uploads answer 503 and catalog listings load without photos.

## 4. Dependency pins

`backend/requirements.txt` pins the direct dependencies and `backend/constraints.txt` pins every runtime package (including transitive ones). The image installs with `pip install -r requirements.txt -c constraints.txt`, so a build next month gives the same packages. To regenerate after an intentional upgrade:

```bash
python3.12 -m venv /tmp/pins && /tmp/pins/bin/pip install -r backend/requirements.txt   # with the new direct pins
/tmp/pins/bin/pip freeze | grep -viE '^(pip|setuptools|wheel)==' > /tmp/new-constraints.txt   # then add the header comment and replace backend/constraints.txt
```

Review the diff, run the full test suite on Python 3.12, run `pip-audit -r backend/constraints.txt --no-deps`, then commit `requirements.txt` and `constraints.txt` together. Frontend dependencies are pinned by `frontend/package-lock.json` (`npm ci` in the image).

## 5. Release gates (all must pass on the release commit)

```bash
# backend, on Python 3.12 (the version the image runs)
cd backend
ruff check .
pytest -q                                              # SQLite
TEST_DATABASE_URL=postgresql://... pytest -q           # real PostgreSQL: concurrency, migrations
DATABASE_URL=postgresql://... alembic upgrade head && DATABASE_URL=postgresql://... alembic check
docker build --target test -t campus-api-test .        # then: docker run --rm campus-api-test  (ruff + pytest in the image)
pip-audit -r constraints.txt --no-deps

# frontend
cd frontend
npm ci && npm run lint && npm test
VITE_CLERK_PUBLISHABLE_KEY=pk_live_... npm run build   # production mode, runs the bundle check
npm audit --omit=dev && npm audit
E2E_PYTHON=<python3.12> E2E_DATABASE_URL=postgresql://.../disposable npm run test:e2e

# operations
SOURCE_DATABASE_URL=... RESTORE_DATABASE_URL=.../campus_restore_scratch ops/backup-restore-check.sh
```

## 6. Backup, restore and rollback

**Before the first production migration, and before every later one:**
1. Confirm what Neon gives you on your plan (point-in-time restore window, branching). Write down the restore window.
2. Create a restore point: a Neon branch or snapshot named `pre-v1.0.0-rc.1`, **and** a logical dump as a second copy:
   ```bash
   pg_dump --format=custom --no-owner --no-privileges --file=campus-pre-release.dump "$DIRECT_DATABASE_URL"
   ```
   Store the dump encrypted, outside the repository.
3. Rehearse the restore once on a scratch database with `ops/backup-restore-check.sh` (it dumps the source, restores into a disposable database whose name contains `scratch`, `restore` or `test`, and compares the Alembic revision and every table's row count). It only reads the source and refuses to run against the same database.
4. Record the current revision (`alembic current`) so the rollback target is known.

**Rollback.** The release migrations 0004, 0005, 0006, 0007, 0008, 0009 and 0010 are additive (new tables, new columns with defaults, indexes, one foreign key). Migration 0007 adds `handover_tokens` and `claim_messages.kind` (default `text`), so the previous image still reads and writes messages normally. Migration 0008 adds `lost_items` and `lost_item_messages` with their indexes, check/unique constraints and foreign keys; it does not touch existing tables, columns or rows, and does not remove the PIN tables. The previous API image keeps working against the new schema, so the normal rollback is **redeploy the previous image tag**. Restore from the backup only if data was damaged. Do not run `alembic downgrade` in production: it drops the PIN, QR handover and Lost Items tables and their records.

**Migration 0008 (Lost Items) upgrade and downgrade.** Upgrade from `0007` to `0008` only creates `lost_items` and `lost_item_messages`; legacy `item_reports` with `report_type = 'missing'` remain unchanged and are not backfilled. Downgrade from `0008` to `0007` drops `lost_item_messages` and `lost_items` (including their indexes and constraints), which deletes every lost-item report and message, so take a backup first. The downgrade does **not** delete Supabase Storage photo objects under `lost-items/`; purge any retained objects manually from the private bucket after a downgrade if they should not remain.

**Migration 0009 (concurrency and search).** Adds `items.search_text` and `lost_items.search_text` (filled for existing rows during the upgrade), an index for the default catalog order, a partial unique index that allows one recovered lost report per found item, and the unlogged table `rate_limit_counters`. Check before upgrading; the upgrade stops without changing anything if this returns rows, because staff must decide which report is right:

```sql
SELECT matched_item_id, count(*) FROM lost_items WHERE status = 'recovered' AND matched_item_id IS NOT NULL GROUP BY matched_item_id HAVING count(*) > 1;
```

The indexes are built inside the migration transaction, which blocks writes to `items` and `lost_items` while it runs (seconds at campus size). The previous image keeps working on this schema, but items it creates or edits are not found by students' keywords until the new image saves them again. Downgrading to `0008` drops only what 0009 added.

**Rolling back the QR handover only.** The QR workflow needs no rollback of the schema. If it misbehaves, set `PICKUP_PIN_ENABLED=true` (the default) so students and staff keep the PIN path, and use the manual handover fallback (ID check and reason). The legacy PIN tables are not removed by migration 0008; keep them until a separate, approved migration retires them. Photos in Supabase Storage are not part of the database backup. Enable the Supabase project's own backup features if the plan has them, and note that deleting a photo row does not delete a backup of the database that referenced it.

## 7. Staging deployment (prepared, not yet executed)

1. Check out the release tag. Build images once and use the same images for staging and production:
   ```bash
   docker compose -f docker-compose.prod.yml build   # IMAGE_TAG=v1.0.0-rc.1, BUILD_MODE=staging, VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
   ```
2. Create the staging database, Supabase project and bucket (section 3), Clerk test instance and Resend domain. Fill `backend/.env.production` with **staging** values and `ENVIRONMENT=staging`.
3. `python -m app.preflight` runs automatically at container start and refuses an unsafe configuration.
4. Migrate: `docker compose -f docker-compose.prod.yml --profile ops run --rm migrate` (direct database URL). Check `alembic current` shows `0010 (head)`.
5. Start the API and web: `docker compose -f docker-compose.prod.yml up -d api web`. Wait for `/api/v1/health/ready`.
6. Create the first administrator: `docker compose -f docker-compose.prod.yml run --rm api python -m app.cli create-admin --email <email> [--no-invite-email]`.
7. Run `check-storage` (section 3), then the smoke checklist (section 9).
8. Sign in, sign up and open a photo with the browser console open: there must be no CSP violations. If a host is missing, add it in `frontend/scripts/csp.mjs` and rebuild.

## 8. Production deployment (to be run by the owner after approval)

Same as section 7 with production values, a `pk_live_` publishable key, `BUILD_MODE=production`, the section 6 backup taken first, and `check-storage` plus the smoke checklist run again. Then:
- schedule daily: `purge-photos` (compose service `retention`) and `purge-pin-attempts` (compose service `retention-pin-attempts`), both profile `ops`;
- point log collection at container stdout, including the `app.audit` logger, and set a retention period (some decisions exist only in these lines);
- watch the first day for spikes in 401, 403 and 5xx, and for `Supabase Storage ... failed` lines.

## 9. Smoke-test checklist (staging, then production)

Tick each item and record who ran it and when.

**Student**
- [ ] Sign up with a valid student ID (6 to 10 digits), sign in, sign out
- [ ] Landing page shows no invented figures, no lockers, no SMS and no "smart" features
- [ ] Browse and search found items. An ID or wallet item shows masked text and no photo
- [ ] Report a found item with a photo: the upload succeeds and the photo appears on the report. A non-image and an oversized file are refused
- [ ] Submit a claim, see it pending, withdraw it, submit again
- [ ] After approval, the claim page shows the approval banner and "Pickup QR code" ("Staff have not sent a pickup QR code yet")
- [ ] After staff send the QR, the student gets an e-mail without the code, and the QR appears in the claim conversation and on the claim page with a valid-until date 72 hours ahead
- [ ] Legacy, only while `PICKUP_PIN_ENABLED=true`: the Pickup PIN section appears under the QR. "Show my pickup PIN" shows 6 digits once. After reload it is not shown, and the page says a PIN was generated earlier
- [ ] "I lost my PIN": confirm, the new PIN appears, the old one is rejected at the desk
- [ ] After handover the claim page shows "Item handed over on ..." and a handover e-mail arrives (sender domain correct, no PIN or message text in it)
- [ ] Messages with staff work; the thread closes after handover
- [ ] Another student's claim URL opened directly is refused

**Administrator**
- [ ] `/admin/login` works; a student account cannot enter the admin area
- [ ] Clerk Dashboard > Protect > Sign-in security: failed attempts allowed 5, lockout duration 5 minutes or longer (the lock on the page alone can be bypassed)
- [ ] Review a found report, approve it: the item appears in the catalog with its photo
- [ ] Two competing claims: approving one rejects the other; both students get e-mail
- [ ] Handover tab, QR: send a QR; scan it (handheld scanner, and the camera over HTTPS); the review shows item, claimant and student ID and nothing is released; "Confirm handover" stays disabled until the physical-ID box is ticked; the same code is refused afterwards; a re-sent code revokes the previous one
- [ ] A forged or edited code, and an expired code (set `HANDOVER_TOKEN_TTL_HOURS=1` on staging or wait), are refused
- [ ] Legacy PIN, only while `PICKUP_PIN_ENABLED=true`: a wrong PIN shows attempts left; five wrong PINs lock with a visible countdown; the field unlocks after 30 seconds; the correct PIN completes the handover
- [ ] Reusing the PIN is refused. "Manual handover (no QR)" works only with the ID box and a reason, and revokes any open QR. Releasing an uncollected item returns it to the catalog
- [ ] Add a second administrator by invitation; deactivating the only other administrator is refused; you cannot deactivate yourself
- [ ] A promoted student with an open claim cannot approve, reject, message or hand over claims on that item
- [ ] Deactivating a student withdraws their pending claims
- [ ] Deleting a photo removes it from the page, and the object is gone from the Supabase bucket

**Platform**
- [ ] `check-storage` all PASS; the Supabase bucket is private; a copied photo URL stops working after 15 minutes
- [ ] `/api/v1/health/ready` is healthy; `/api/v1/docs` returns 404
- [ ] The API refuses to start with `PICKUP_PIN_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` unset
- [ ] Response headers: `Cache-Control: no-store` on API responses, no CSP violations in the console, HSTS present at the platform
- [ ] No QR token, PIN or key in browser console, local storage, URLs, message lists, notifications, e-mails or logs. The QR token appears only in the claimant's `GET /claims/{id}/handover` response, and the PIN only in the single PIN issue response
- [ ] The browser loads the QR decoder from this site (no CDN request). If you replace the default Content-Security-Policy, keep `'wasm-unsafe-eval'` in `script-src` (the camera decoder is WebAssembly)
- [ ] Audit lines present for promote, deactivate, review, handover and refused own-claim or conflicted-item attempts, IDs only
- [ ] Backup restore drill done and recorded; migration rehearsed on a copy of staging data
- [ ] With the Supabase project paused or the key wrong, uploads answer 503 and the catalog still loads without photos (staging only, then restore)

## 10. Testing Supabase Storage against a real staging project

Do this on **staging first**, with the staging project's own key. Nothing here touches the application database. The only thing written to the bucket is one temporary test image under `healthcheck/`, which the command deletes.

**Variables**

| Variable | Value | Secret? |
|---|---|---|
| `SUPABASE_URL` | `https://<staging-project-ref>.supabase.co` | no |
| `SUPABASE_SERVICE_ROLE_KEY` | the staging project's secret key (`sb_secret_...`) | **yes, server only** |
| `SUPABASE_STORAGE_BUCKET` | `campus-lost-and-found` (the bucket you created) | no |
| `SUPABASE_PUBLISHABLE_KEY` | the staging project's publishable key (optional, only for step B2) | no (it is public by design) |

**A. The application's own end-to-end check** (preferred; needs no database and no Clerk):

```bash
cd backend
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt -c constraints.txt   # once

export SUPABASE_URL="https://<staging-project-ref>.supabase.co"
export SUPABASE_STORAGE_BUCKET="campus-lost-and-found"
read -rs -p "Supabase secret key: " SUPABASE_SERVICE_ROLE_KEY; echo; export SUPABASE_SERVICE_ROLE_KEY   # typed, not echoed, not in shell history

.venv/bin/python -m app.maintenance check-storage; echo "exit code: $?"
unset SUPABASE_SERVICE_ROLE_KEY
```

The same check from the built image:

```bash
docker run --rm -e ENVIRONMENT=development \
  -e SUPABASE_URL -e SUPABASE_STORAGE_BUCKET -e SUPABASE_SERVICE_ROLE_KEY \
  campus-retrieval-api:v1.0.0-rc.1 python -m app.maintenance check-storage
```

(`-e NAME` without a value passes the variable from your shell. `ENVIRONMENT=development` stops the container's start-up configuration check from asking for the unrelated Clerk, database and e-mail settings.)

Expected: seven `PASS` lines (see section 3) and exit code 0. Exit code 1 and a `FAIL` line mean: wrong URL or key (`configuration` or `storage reachable`), bucket missing (`bucket exists`), **bucket public** (`bucket is private`), or a storage policy that allows anonymous reads (`object URL without a signature is refused`, `public URL is refused`). Fix the project settings and re-run until all seven pass. Never put the key in a command line argument, a ticket or chat.

**B. Independent checks that do not use the application** (to prove the privacy claims yourself):

```bash
BASE="$SUPABASE_URL/storage/v1"

# B1. Bucket settings. Expect "public": false, "file_size_limit": 5242880, and the three image MIME types.
curl -sS "$BASE/bucket/$SUPABASE_STORAGE_BUCKET" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" | python3 -m json.tool

# B2. The public (browser) key must not be able to list the bucket. Expect [] or an error, never object names.
curl -sS -X POST "$BASE/object/list/$SUPABASE_STORAGE_BUCKET" \
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" -H "Authorization: Bearer $SUPABASE_PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" -d '{"prefix":"","limit":5}'

# B3. A real photo key (upload one photo through the staging app first, then read s3_object_key from the
#     administrator's photo list, or: psql "$STAGING_DATABASE_URL" -Atc "select s3_object_key from item_photos limit 1").
#     Direct and public URLs must NOT return 200 (expect 400, 401 or 404).
KEY="items/<item-id>/<uuid>.jpg"
curl -s -o /dev/null -w "object URL, no signature : %{http_code}\n" "$BASE/object/$SUPABASE_STORAGE_BUCKET/$KEY"
curl -s -o /dev/null -w "public URL               : %{http_code}\n" "$BASE/object/public/$SUPABASE_STORAGE_BUCKET/$KEY"
```

**C. Through the staging application** (needs a signed-in staging user):
1. As an administrator, add a photo to an item. The photo shows. In the browser's network tab its URL is `https://<ref>.supabase.co/storage/v1/object/sign/...?token=...`, and the service key appears nowhere in any request or response.
2. Copy that photo URL. It loads in a private window now and returns an error after `PRESIGNED_URL_TTL_SECONDS` (15 minutes; for a quicker test set `PRESIGNED_URL_TTL_SECONDS=60` on staging for the test, then restore it).
3. Delete the photo in the app. The object disappears from Storage in the Supabase dashboard, and the old URL stops working.
4. Failure behaviour: set a wrong `SUPABASE_SERVICE_ROLE_KEY` on staging only, restart the API, and confirm an upload answers 503 with "Photo storage is unavailable" while the catalog still lists items (without photos). Put the right key back.

Record the result of A, B1 to B3 and C in the sign-off sheet (date, who, PASS or FAIL).

## 11. Neon backup and restore rehearsal

Run the whole rehearsal on **staging** before the release, and the same steps against production immediately before the production migration. Use **direct** connection strings (in the Neon console, Connect, turn off "Connection pooling": the host has no `-pooler`) for `pg_dump`, `psql` and Alembic.

**Variables** (secrets: keep them out of shell history and tickets)

| Variable | Meaning |
|---|---|
| `STAGING_DATABASE_URL` | direct URL of the staging database (read only for the rehearsal) |
| `SCRATCH_ADMIN_URL` | direct URL of a role that can `CREATE DATABASE` on a **scratch branch** (never the staging or production branch) |
| `NEON_PROJECT_ID` | project id, only if you use the `neonctl` CLI |

**Steps**
1. **Tools.** `pg_dump --version` must be at least the server's major version (`psql "$STAGING_DATABASE_URL" -Atc "show server_version"`).
2. **Note the starting point.** `psql "$STAGING_DATABASE_URL" -Atc "select version_num from alembic_version"` and the row counts (the script in step 5 prints them).
3. **Restore point (Neon branch).** In the console create a branch from the staging branch named `pre-v1.0.0-rc.1` (copy-on-write, instant). With the CLI: `neonctl branches create --project-id "$NEON_PROJECT_ID" --name pre-v1.0.0-rc.1 --parent <staging-branch>` (check the flags with `neonctl branches create --help`: they differ between CLI versions). Write down the branch name and the time. This is the fastest rollback for data damage.
4. **Second copy (logical dump).** Independent of Neon's retention:
   ```bash
   pg_dump --format=custom --no-owner --no-privileges --file="campus-staging-$(date +%F).dump" "$STAGING_DATABASE_URL"
   gpg --symmetric --cipher-algo AES256 "campus-staging-$(date +%F).dump" && shred -u "campus-staging-$(date +%F).dump"
   ```
   Keep the encrypted file outside the repository.
5. **Restore rehearsal into a scratch database.** The script dumps the source, restores into the scratch database and compares the Alembic revision and every table's row count. It refuses to run against the same database or against a database whose name lacks `scratch`, `restore` or `test`.
   ```bash
   psql "$SCRATCH_ADMIN_URL" -c "CREATE DATABASE campus_restore_scratch"
   export SOURCE_DATABASE_URL="$STAGING_DATABASE_URL"
   export RESTORE_DATABASE_URL="<SCRATCH_ADMIN_URL with /campus_restore_scratch as the database name>"
   ops/backup-restore-check.sh
   ```
   Expect every line `PASS` and `RESULT: backup restores cleanly`. Write down how long it took and the dump size: that is your restore-time estimate.
6. **Point-in-time restore test.** In the console (or `neonctl branches create ... --parent <staging-branch>@<timestamp>`), create a branch from a time a few minutes ago and confirm the data is as it was then. Write down the history window your Neon plan gives you. If it is shorter than you need, rely on dumps (step 4) for older recovery points.
7. **Migration rehearsal on real data.** Branch the staging branch **before** the release migrations, then:
   ```bash
   export DATABASE_URL="<direct URL of the rehearsal branch>"
   cd backend && alembic current && alembic upgrade head && alembic current && alembic check
   ```
   Expect `0010 (head)` and "No new upgrade operations detected". Then point a staging API at that branch and run the smoke checklist (section 9). Do not run `alembic downgrade` on staging branches you want to keep: it drops the PIN, QR handover and Lost Items tables.
8. **Clean up.** Delete the rehearsal branches and the scratch database (`DROP DATABASE campus_restore_scratch`), and remove local dump files you no longer need.
9. **Record evidence:** date, person, Neon branch name, dump size, restore duration, revision before and after, result of the script. Attach it to the release sign-off. The release does not proceed without it.

The rollback path for the release itself is in section 6: redeploy the previous image tag, and restore from `pre-v1.0.0-rc.1` only if data was damaged.

---

## 11. QR handover transition and PIN retirement

1. **Deploy** the release with `PICKUP_PIN_ENABLED=true` (default). Migration 0007 is additive and runs with the other migrations. Set `QR_SIGNING_SECRET` (already required) and, if needed, `HANDOVER_TOKEN_TTL_HOURS` (default 72).
2. **Verify** the QR flow on staging with the smoke checklist, then in production for real pickups. Staff send the QR; the PIN screens stay visible as a fallback.
3. **Retire the PIN** when the QR flow is verified: set `PICKUP_PIN_ENABLED=false` and restart the API. The PIN endpoints answer 404 and the PIN screens disappear. Nothing is deleted. Setting it back to `true` restores the PIN path.
4. **Approved claims at the switch-over** have no QR yet. An administrator sends one (claim page, conversation or Handover tab), or uses the manual fallback.
5. **Remove the PIN code and tables (not part of this release).** A future, separately approved migration (not `0008`, which adds the Lost Items tables) would drop `pickup_pins`, `pickup_pin_attempts`, `uq_claims_id_item` and the composite foreign key. It is destructive and needs its own approval, a database backup and a check of the row counts first. It is not in the repository yet.
