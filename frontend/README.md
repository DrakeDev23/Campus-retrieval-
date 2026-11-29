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
├── api/
│   ├── index.js             # apiClient singleton; picks real fetch or mock transport
│   ├── client.js            # Bearer token, JSON/multipart, ApiError on non-2xx
│   ├── errors.js            # §9.1 error envelope -> ApiError
│   ├── queryKeys.js         # TanStack Query keys
│   ├── services/            # One module per API group, endpoints exactly as in §6
│   ├── transport/           # fetchTransport.js (real backend)
│   └── mock/                # Mock adapter: router, seeded db, handlers per API group
├── auth/                    # Clerk / mock identity, GET /auth/me, route guards
├── routes/                  # Frontend paths and per-role navigation
├── components/app/          # App and public layouts, dev toolbar
├── components/feedback/     # Loading, empty and error (401/403/404/...) states
└── features/                # Pages grouped by feature
```

The older prototype files in `src/pages`, `src/services`, `src/context` and
`src/components/{dashboard,admin,auth,common}` are no longer routed.

## Environment

Copy `.env.example` to `.env`.

| Variable | Effect |
|---|---|
| `VITE_USE_MOCKS=true` | All `/api/v1` calls are served by the in-browser mock adapter. With no Clerk key, the sign-in page offers seeded student and administrator accounts. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Enables Clerk sign-in. Works with mocks on or off. |
| `VITE_API_BASE_URL` | Real API base path, default `/api/v1`. |

Roles always come from `GET /api/v1/auth/me`, never from Clerk metadata.
Mock code is excluded from builds with `VITE_USE_MOCKS` off.

## Routing

| Path | Access | Page |
|---|---|---|
| `/` | Public | Home |
| `/how-it-works` | Public | How It Works |
| `/login/*`, `/register/*` | Public | Clerk sign-in / sign-up (mock account picker in mock mode) |
| `/app` | Signed in | Redirects to the role's home |
| `/dashboard` | Student | Student home |
| `/admin` | Administrator | Admin portal |
| `*` | Public | 404 Not Found |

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
