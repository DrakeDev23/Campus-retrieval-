# Campus Lost-and-Found Retrieval System

A centralized web-based platform designed to make reporting, finding, and retrieving lost belongings easier within the campus community.

The Campus Lost-and-Found Retrieval System provides students with a convenient way to report missing or found items, browse available listings, submit ownership claims, and communicate securely during the retrieval process. It also provides campus administrators with tools to review reports, verify claims, and manage the return of lost belongings.

## Purpose

Traditional campus lost-and-found processes can be difficult to manage when reports are scattered across different offices, social media groups, or informal communication channels.

This system aims to address these challenges by providing a centralized platform where lost-and-found information can be organized, searched, and managed efficiently.

Its primary goals are to:

- Simplify the reporting of missing and found belongings.
- Help students discover items reported by other members of the campus community.
- Provide a structured and secure ownership verification process.
- Improve communication between students and administrators.
- Promote accountability and transparency throughout item retrieval.
- Reduce the time and effort required to reunite students with their belongings.

## Target Users

### Students

The primary users of the platform are students within the campus community.

Students can use the system to:

- Report belongings they have lost.
- Submit reports for items they have found.
- Browse and search currently available found-item listings.
- Submit claims when they believe an item belongs to them.
- Communicate privately with administrators during claim verification.
- Track their submitted reports and ownership claims.
- Receive e-mail notifications about relevant updates.

### Campus Administrators

Campus administrators are responsible for managing and overseeing lost-and-found operations.

Administrators can use the system to:

- Review and moderate submitted reports.
- Verify found-item information before making listings available.
- Manage active item listings.
- Review, approve, or reject ownership claims.
- Communicate with students during verification.
- Confirm item handovers and maintain retrieval records.

## How to Use the System

### For Students

1. **Access the platform** — Register or sign in using your account.
2. **Report an item** — Submit a missing-item or found-item report with the required information and photographs, when applicable.
3. **Search for belongings** — Browse active found-item listings and search for items that may belong to you.
4. **Submit an ownership claim** — Select the item and provide the information requested to establish ownership.
5. **Complete verification** — Communicate with the administrator and provide additional information when requested.
6. **Retrieve your item** — Follow the administrator's instructions and wait for the handover to be confirmed.

### For Campus Administrators

1. **Sign in** — Access the administrative interface using an authorized administrator account.
2. **Review reports** — Examine submitted missing-item and found-item reports.
3. **Manage listings** — Verify information and manage eligible found-item listings.
4. **Process claims** — Evaluate ownership claims and request additional information when necessary.
5. **Coordinate retrieval** — Communicate with students and arrange item handovers.
6. **Confirm handover** — Record the completed retrieval in the system.

## Technology Stack

- **Frontend:** React.js, Vite, React Router DOM, TanStack Query, Tailwind CSS
- **Backend:** FastAPI, Python, Pydantic, SQLAlchemy
- **Database:** PostgreSQL (Neon)
- **Authentication:** Clerk
- **Image Storage:** Supabase Storage
- **Email Notifications:** Resend
- **API:** RESTful JSON API

## Project Status

The MVP workflows are implemented: reporting, catalog search, claims, private messaging, admin review, handover and release, account deactivation and deletion. See `backend/README.md` and `frontend/README.md` for setup.

Behaviour worth knowing:

- Photos of ID, wallet and document items (`items.is_sensitive`) are never returned to students, and numbers of 6 or more digits in their text (student IDs have 6 to 10) are masked everywhere students see item text: catalog, claims, QR cards, e-mails and search filters. E-mail addresses and phone numbers are masked in all student-facing item text. Administrators see everything.
- Uploaded photos are decoded and re-encoded (metadata such as GPS position is removed). Administrative decisions are written to the `app.audit` log.
- Requests are rate limited per account and per kind of action, with a high ceiling per address. Counters are in process memory; set `RATE_LIMIT_BACKEND=database` before running more than one worker or replica.
- Approving a claim rejects competing pending claims. An administrator can release a claimed item that was not collected (`PATCH /items/{id}/status` with `active`).
- Deleting an account anonymises the local record. The Clerk identity must be deleted separately in Clerk.
- Student IDs are what people type at sign-up, so they show as "ID not verified" until staff compare the physical card (Users tab, or automatically when a handover with the ID check completes). If someone used another student's number, an administrator frees or corrects it in the Users tab.
- There is no mock API or seeded data in the application. Sign-in is Clerk only.
- QR handover (primary): after approval an administrator sends a signed pickup QR through the claim's Messages thread (valid 72 hours, a new one revokes the old one). The student shows it with their student ID. The administrator scans it (handheld scanner or camera) in the Handover tab, reviews the claim, ticks that the physical ID was checked and confirms. Scanning alone never releases the item, and a code works once. If the QR cannot be scanned, manual handover needs the ID check and a reason. See `docs/api-design.md` section 20.
- Legacy pickup PIN: the student-generated 6-digit PIN stays available while `PICKUP_PIN_ENABLED=true` (default) so it can serve as a rollback path. Set it to `false` once the QR flow is verified. See `docs/api-design.md` section 19.
- Faculty roles, department routing, proxy pickup, message attachments, read receipts, printable release receipts and separate floor/room fields are Phase 2 (`docs/product-manager-specification.md` §11).
- Production builds enforce a Content-Security-Policy whose Clerk host is taken from the publishable key (`frontend/README.md`).

## Running and deploying

For a release (secrets, Supabase Storage, backups, staging, smoke checklist) follow `docs/release-runbook.md`.

- Development: `docker compose up --build` (PostgreSQL, API, Vite dev server).
- Production-style: `docker-compose.prod.yml` (nginx serving the built SPA and proxying `/api` to the API; PostgreSQL, Supabase Storage and Resend are external). The API refuses to start with unsafe settings; the frontend build refuses mock switches, test Clerk keys in production mode and secrets in `VITE_*`.

Checks:

```bash
cd backend && ruff check . && TEST_DATABASE_URL=... pytest && DATABASE_URL=... alembic check
cd frontend && npm run lint && npm test && VITE_CLERK_PUBLISHABLE_KEY=pk_live_... npm run build
cd frontend && E2E_DATABASE_URL=... npm run test:e2e   # real API + PostgreSQL; Clerk and Supabase Storage stubbed
```

## Admin handover

Administrators never need a student ID. Students still must have one (6 to 10 digits).

**First administrator (once).** Run this with the stack up:

```bash
docker compose exec backend python -m app.cli create-admin --email <email>
```

If that address already has an account here, it is promoted at once. Otherwise an invitation is recorded
and Clerk e-mails a sign-up link; the person becomes an administrator when they first sign in with that
verified address. If the person already has a Clerk account (for example one you created in the Clerk
dashboard with a password and a verified email), add `--no-invite-email` and they sign in at
`/admin/login`. Administrators do not need a student ID. In Clerk, Username must be enabled but
**not required**. There is no environment variable for this.

**Add a successor.** Sign in at `/admin/login`, open **Administrators** in the sidebar and use
**Add administrator** (name and email).
- New address: Clerk e-mails an invitation. The person opens the link, chooses a password, and is an
  administrator from their first sign-in. The role is matched on the verified email. Invitations expire
  after `ADMIN_INVITE_TTL_DAYS` (14) and can be revoked from the same page.
- Address that already has an account here (for example a student): the account is promoted at once.
- Address that already exists in Clerk but has never signed in here: no e-mail is sent. They sign in at `/admin/login`.

**Retire the former administrator.** After the successor has signed in, open **Administrators** and
choose **Deactivate** (blocks sign-in, reversible) or **Demote** (becomes a student) for the former
administrator. The system refuses (409) any change that would leave no active administrator, so add
or reactivate someone else first. Every promotion, demotion, deactivation and reactivation is written
to the `app.audit` log with the acting and the affected account.

**Break-glass: nobody can sign in as administrator.** Promote one existing account directly in the
database the API uses. With the Docker setup that is the compose `db` service, not the
`DATABASE_URL` in `backend/.env` (compose overrides it):

```bash
docker compose exec db psql -U postgres -d campus_retrieval -c \
  "UPDATE users SET role = 'administrator', is_active = true WHERE email = 'you@example.edu';"
```

Without Docker, run the same `UPDATE` with `psql "$DATABASE_URL"`. The person must have signed in at
least once so that the row exists. The role is read from the database on every request, so no restart is
needed; sign out and in once to clear the 5-minute browser cache of the profile.

## Known limitations and future work

Not built yet. Each item is planned, not available:

- Faculty role and workflows
- Classroom sweep intake
- Department routing
- Proxy pickup
- A single-step `POST /claims/redeem`. QR handover is two steps by design: scan, then confirm after the ID check.
- A full notification inbox. In-app notifications cover unread claim messages only (bell icon and Messages inbox); everything else is e-mail only.
- Editable phone number

## Project Scope

The system is intended for campus-based lost-and-found operations. It focuses on improving how students report, discover, claim, and retrieve belongings while providing administrators with a structured way to manage the process.

It is not intended to replace physical campus lost-and-found facilities. Instead, it serves as a digital platform that supports and organizes their operations.

## Database

The system uses **PostgreSQL** as its exclusive relational database, hosted through Neon. SQLite is not used.

## Project Goal

To establish a more organized, accessible, and reliable campus lost-and-found process by connecting students and administrators through a centralized digital platform.