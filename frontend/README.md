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
├── constants/catalog.js     # Category and building lists (frontend proposal; seed data uses only these)
├── api/
│   ├── index.js             # apiClient singleton; picks real fetch or mock transport
│   ├── client.js            # Bearer token, JSON/multipart, ApiError on non-2xx
│   ├── errors.js            # §9.1 error envelope -> ApiError
│   ├── queryKeys.js         # TanStack Query keys (users, items, reports, claims, messages, qr)
│   ├── invalidate.js        # Invalidate several key prefixes after a mutation
│   ├── services/            # One module per API group: auth, users, items, reports, claims, messages, qr
│   ├── transport/           # fetchTransport.js (real backend)
│   └── mock/                # Mock adapter: router, seeded db, handlers per API group, same rules as the backend
├── auth/                    # Clerk / mock identity, GET /auth/me, route guards
├── routes/                  # Frontend paths and per-role navigation
├── components/app/          # App and public layouts, dev toolbar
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

Copy `.env.example` to `.env`.

| Variable | Effect |
|---|---|
| `VITE_USE_MOCKS=true` | All `/api/v1` calls are served by the in-browser mock adapter. With no Clerk key, the sign-in page offers seeded student and administrator accounts. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Enables Clerk sign-in. Works with mocks on or off. |
| `VITE_API_BASE_URL` | Real API base path, default `/api/v1`. |

Roles always come from `GET /api/v1/auth/me`, never from Clerk metadata.
Mocks only run under `npm run dev`. Every `vite build` excludes the mock adapter, mock sign-in and
the dev toolbar, whatever `VITE_USE_MOCKS` says.

In mock mode the dev toolbar's **Expire photo URLs** revokes every issued photo URL, to exercise
the refetch-on-error path for presigned S3 URLs.

## Routing

| Path | Access | Page |
|---|---|---|
| `/` | Public | Home |
| `/how-it-works` | Public | How It Works |
| `/login/*`, `/register/*` | Public | Clerk sign-in / sign-up (mock account picker in mock mode) |
| `/app` | Signed in | Redirects to the role's home |
| `/dashboard` | Student | Student home: claims tracker, my reports, profile (name editing) |
| `/browse-found-items` | Signed in | Item search. Filters live in the query string: `keyword`, `category`, `location` (building), `page` |
| `/browse-found-items/:itemId` | Signed in | Item detail with photos; administrators get "Manage item" and "Claims" links |
| `/browse-found-items/:itemId/claim` | Student | Claim form (`POST /claims`) |
| `/reports/new?type=found\|missing` | Signed in | Found or missing report with optional photo (`POST /reports`) |
| `/reports/:reportId` | Signed in | Report detail; owner can edit, add photos or cancel while pending (backend enforces ownership) |
| `/claims/:claimId` | Signed in | Claim detail: status history, withdraw, messages (polled every 10 s), pickup QR when approved (backend enforces ownership) |
| `/admin?tab=reports\|claims\|handover\|catalog` | Administrator | Admin portal: pending reports review, items with pending claims, handover confirmation, catalog |
| `/admin/items/new` | Administrator | Record a found item (`POST /items`) |
| `/admin/items/:itemId` | Administrator | Manage item: edit, archive, photos (upload, set primary, delete) |
| `/admin/items/:itemId/claims` | Administrator | Competing claims for one item, approve/reject side by side |
| `*` | Public | 404 Not Found |

The pickup QR code is informational only. Staff confirm a handover in the Handover tab after checking
the student's ID and comparing the pickup reference; there is no scanning or redemption flow.

A signed-in user who opens a page for another role sees a 403 page.

Because this is a single-page app, direct URL access and page refreshes on
routes other than `/` need a server-side fallback that always serves
`index.html`. `npm run dev` and `npm run preview` already handle this via
Vite's SPA fallback. For production static hosting:

- **Netlify:** `public/_redirects` rewrites all paths to `index.html`.
- **Vercel:** `vercel.json` defines an equivalent rewrite rule.
- **Other static hosts/Nginx:** configure a fallback rule such as
  `try_files $uri /index.html;`.

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Development Server
```bash
npm run dev
```
The application runs locally on `http://localhost:3000` with API proxy forwarding `/api` requests to `http://localhost:8000`.

### 3. Production Build
```bash
npm run build
```
Build output is generated in `dist/`.
