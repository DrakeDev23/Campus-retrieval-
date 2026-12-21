# Frontend Application — Campus Lost-and-Found System

## Overview

This directory contains the ReactJS frontend single-page application (SPA) for the Campus Lost-and-Found Retrieval System.

## Technology Stack

- **Framework:** React 18
- **Build Tool:** Vite 6
- **Routing:** React Router DOM v7
- **Server State & Data Fetching:** TanStack Query v5
- **Styling:** Tailwind CSS v3 & PostCSS

## Application Structure

The app is built against the contract in `docs/api-design.md`. New code lives in:

```text
src/
├── main.jsx                 # QueryClient, router, identity and current-user providers
├── App.jsx                  # Route map (public, any role, student, administrator)
├── config/env.js            # Only place that reads import.meta.env
├── constants/enums.js       # Every role/status/decision value (api-design.md §5, §7.3, §15)
├── constants/catalog.js     # Category and building lists
├── api/
│   ├── index.js             # apiClient singleton (fetch transport to the FastAPI backend)
│   ├── client.js            # Bearer token, JSON/multipart, ApiError on non-2xx
│   ├── errors.js            # §9.1 error envelope -> ApiError
│   ├── queryKeys.js         # TanStack Query keys (users, items, reports, claims, messages, qr)
│   ├── invalidate.js        # Invalidate several key prefixes after a mutation
│   ├── services/            # One module per API group: auth, users, items, reports, claims, messages, qr
│   └── transport/           # fetchTransport.js
├── auth/                    # Clerk identity, GET /auth/me, route guards
├── routes/                  # Frontend paths and per-role navigation
├── components/app/          # App and public layouts
├── components/feedback/     # Loading, empty and error (401/403/404/...) states
├── components/ui/           # Shared form controls, confirm dialog, photo picker, badges, class strings
└── features/
    ├── home/                # Student home (claims tracker, reports list, profile editor)
    ├── items/               # Catalog search and item detail
    ├── reports/             # Found/missing report form, report detail, "my reports"
    ├── claims/              # Claim form, claim detail (timeline, messages, pickup QR), "my claims"
    └── admin/               # Admin portal tabs, competing-claims review, item create/manage
```

`src/components/landingPage/` holds the public home page sections, `src/components/common/Breadcrumb.jsx`
and `src/components/layout/ScrollToTop.jsx` are shared by the public pages, and `src/pages/` keeps only
How It Works and the 404 page. The earlier prototype components have been removed.

## Environment

Copy `.env.example` to `.env`. Every `VITE_*` value is inlined into the public JavaScript bundle,
so only public values belong here.

| Variable | Effect |
|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key. Required: Clerk is the only sign-in method. Without it the sign-in page says sign-in is not configured. |
| `VITE_API_BASE_URL` | API base, default `/api/v1` (same origin, proxied by Vite in dev and by nginx in production). |

Roles always come from `GET /api/v1/auth/me`, never from Clerk metadata.

There is no mock API, mock sign-in, seeded data or dev toolbar in `src/`; they were removed.
`npm run dev` talks to a real backend (`API_PROXY_TARGET`, default `http://localhost:8000`).

### Build guards

`vite.config.js` refuses to build when:

- `VITE_USE_MOCKS` is set to anything but empty or `false` (the old mock switch),
- a `VITE_*` variable is named like a secret (`SECRET`, `TOKEN`, `PASSWORD`, `API_KEY`, ...) or holds
  a server secret value (`sk_live_`/`sk_test_`, Resend `re_...`, AWS `AKIA...`, a Supabase `sb_secret_...` or `service_role` key, a Postgres URL),
- production mode (`npm run build`) has no `pk_live_` Clerk key; staging mode
  (`npm run build:staging`) accepts `pk_test_`,
- `VITE_API_BASE_URL` is neither a same-origin path nor `https://`.

After every build, `scripts/check-bundle.mjs` scans `dist/` and fails if it finds the former
mock accounts, mock tokens, mock image labels, e2e-only identity code, test tokens or server
secrets. Run it on its own with `npm run check:bundle`.

## Routing

| Path | Access | Page |
|---|---|---|
| `/` | Public | Home |
| `/how-it-works` | Public | How It Works |
| `/login/*`, `/register/*` | Public | Clerk sign-in / sign-up |
| `/app` | Signed in | Redirects to the role's home |
| `/dashboard` | Student | Student home: claims tracker, my reports, profile (name editing) |
| `/browse-found-items` | Signed in | Item search. Filters live in the query string: `keyword`, `category`, `location` (building), `page` |
| `/browse-found-items/:itemId` | Signed in | Item detail with photos; administrators get "Manage item" and "Claims" links |
| `/browse-found-items/:itemId/claim` | Student | Claim form (`POST /claims`) |
| `/reports/new?type=found\|missing` | Signed in | Found or missing report with optional photo (`POST /reports`) |
| `/reports/:reportId` | Signed in | Report detail; owner can edit, add photos or cancel while pending (backend enforces ownership) |
| `/claims/:claimId` | Signed in | Claim detail: status history, withdraw, messages (polled every 10 s), pickup QR when approved (backend enforces ownership) |
| `/admin?tab=reports\|claims\|handover\|catalog\|users` | Administrator | Admin portal: pending reports review, items with pending claims, handover confirmation or release, catalog, account deactivation |
| `/admin/items/new` | Administrator | Record a found item (`POST /items`) |
| `/admin/items/:itemId` | Administrator | Manage item: edit, archive, photos (upload, set primary, delete) |
| `/admin/items/:itemId/claims` | Administrator | Competing claims for one item, approve/reject side by side |
| `*` | Public | 404 Not Found |

The pickup QR code is informational only. Staff confirm a handover in the Handover tab after checking
the student's ID and comparing the pickup reference; there is no scanning or redemption flow.

A signed-in user who opens a page for another role sees a 403 page.

Because this is a single-page app, every unknown path must serve `index.html`. The production
image's nginx config (`nginx/default.conf.template`) does this with `try_files`, and so do
`public/_redirects` (Netlify) and `vercel.json` (Vercel) for those hosts.

## Getting Started

```bash
npm ci
cp .env.example .env     # Clerk publishable key (pk_test_ is fine for development)
npm run dev              # http://localhost:3000, /api proxied to http://localhost:8000
```

Start the backend first (`backend/README.md`).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with the `/api` proxy |
| `npm run build` | Production build (needs `pk_live_`), then the bundle check |
| `npm run build:staging` | Staging build (accepts `pk_test_`), then the bundle check |
| `npm run lint` | ESLint (React, hooks, jsx-a11y), zero warnings allowed |
| `npm run test` | Vitest unit and component tests (jsdom; services are stubbed per test with `vi.mock`) |
| `npm run test:e2e` | Playwright against the real FastAPI app and PostgreSQL (below) |
| `npm run check` | lint + test + production build |

### End-to-end tests

`npm run test:e2e` starts two servers:

- `backend/tests/e2e_app.py`: the real FastAPI app on a disposable PostgreSQL database
  (`E2E_DATABASE_URL`, migrated with Alembic and wiped before each test). Only Clerk and Supabase are
  replaced: `Bearer test:<id>` is accepted for three fixture accounts, and Supabase Storage is an in-memory fake. Emails are
  recorded, not sent. It refuses to start with `ENVIRONMENT=staging` or `production` and is not
  in the backend runtime image.
- a `vite build --mode e2e` of this app, served by `vite preview`. In that mode only,
  `src/auth/IdentityProvider.jsx` is replaced by `e2e/support/TestIdentityProvider.jsx`. The
  output goes to `dist-e2e/`, never `dist/`.

```bash
E2E_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/campus_e2e npm run test:e2e
# E2E_PYTHON=/path/to/python if the backend venv is not backend/venv
```

Real Clerk sign-in is not exercised by these tests; check it on staging.

## Production deployment

The `Dockerfile` builds the bundle and serves it with unprivileged nginx on port 8080:

```bash
docker build -t campus-web --build-arg VITE_CLERK_PUBLISHABLE_KEY=pk_live_... .
docker run -p 8080:8080 -e API_UPSTREAM=http://api:8000 campus-web
```

- `BUILD_MODE=staging` (build arg) for a `pk_test_` key.
- `NGINX_RESOLVER`: DNS server used to re-resolve `API_UPSTREAM` every 10 s (default
  `127.0.0.11`, Docker's embedded DNS; on Kubernetes use the cluster DNS address). Without it a
  replaced API container would get 502s until nginx restarted.
- `API_UPSTREAM`: where nginx proxies `/api/`. The browser calls the API on the same origin, so
  no CORS preflight is needed, but `BACKEND_CORS_ORIGINS` must still list the site origin
  because it is also the allow-list for the Clerk token's `azp` claim.
- `CONTENT_SECURITY_POLICY`: enforced header value, empty by default because the right policy
  depends on your Clerk Frontend API host (a custom domain such as `clerk.example.edu` in
  production) and Supabase project host (`https://<project-ref>.supabase.co`, where signed photo URLs point; the default report-only policy allows `https://*.supabase.co` for images).
- `CONTENT_SECURITY_POLICY_REPORT_ONLY`: the image ships a default policy in **report-only**
  mode. Browsers log violations in the console and block nothing. It has not been checked
  against a live Clerk instance. To enforce: open the deployed site with the console open, add
  your Clerk and Supabase hosts to the policy until no violations remain, then set the result as
  `CONTENT_SECURITY_POLICY`. Until then the site has no enforced CSP.
- nginx sets `X-Forwarded-For` to the connecting address. If a load balancer sits in front,
  configure `set_real_ip_from` for it.
- `/healthz` is the container health check. `index.html` is served `no-cache`; `/assets/*` is
  cached for a year (file names are content-hashed).

`docker-compose.prod.yml` in the repository root wires this image to the API image.
