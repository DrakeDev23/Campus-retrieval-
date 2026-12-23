# API Design Documentation

## 1. Introduction and Purpose

The Item Finder / Campus Lost-and-Found Retrieval System uses a FastAPI backend to expose a RESTful API for the ReactJS frontend. This API design document describes the proposed API layer that supports the workflows defined in the system architecture and database design documents. It was written as a pre-implementation specification for an undergraduate capstone project. The MVP it describes is now implemented; see the Implementation Status section at the end of this document.

The API is designed around the following core responsibilities:

- authenticate users through Clerk and map them to local application profiles
- manage item records and item status transitions
- submit, review, and manage found or missing item reports
- support item search and filtering
- handle claim submission and administrative verification
- maintain private claim communication threads
- store and reference item photo metadata associated with Supabase Storage objects
- trigger internal email notifications through Resend
- generate QR references for verified claim workflows

The API remains consistent with the approved technology stack:

- FastAPI
- Python
- Pydantic
- SQLAlchemy ORM
- PostgreSQL on Neon
- Clerk for identity authentication
- Supabase Storage for object storage
- Resend for email delivery

Every endpoint in section 6 is implemented in `backend/app/api/v1/endpoints/`. Where this document and the code differ, the Implementation Status section at the end lists the difference.

---

## 2. API Architecture and Design Principles

The API follows RESTful resource-oriented design and is organized into modular router groups under a versioned base path. The system uses /api/v1 as the proposed API prefix, subject to confirmation during implementation.

The API design is guided by the following principles:

- resource-oriented endpoints using lowercase plural nouns
- correct use of HTTP methods and status codes
- backend-enforced authentication and authorization
- validation of all incoming payloads with Pydantic
- consistent JSON request and response schemas
- support for pagination, filtering, and sorting where expected
- ownership checks before mutation or retrieval of restricted resources
- clear separation between routers, schemas, service logic, and database access
- secure handling of file upload and sensitive claim conversations

The FastAPI backend acts as the central authority for application logic. It validates Clerk-issued tokens, resolves the associated local user profile, checks authorization, and applies ownership and business rules before accessing PostgreSQL or interacting with external services.

---

## 3. API Base URL and Versioning

The base path is:

- /api/v1

This version prefix provides a stable foundation for future API changes while allowing separate routing for future versions if needed.

Example resource pattern:

- /api/v1/items
- /api/v1/reports
- /api/v1/claims
- /api/v1/claims/{claim_id}/messages
- /api/v1/items/{item_id}/photos

Versioning remains a proposal and may be confirmed later in implementation planning.

---

## 4. Authentication and Authorization

### 4.1 Authentication Model

The architecture separates authentication and authorization as two distinct concerns:

1. Clerk handles authentication and identity verification.
2. FastAPI verifies the Clerk session token and determines the authenticated user.
3. FastAPI retrieves the corresponding local user profile from PostgreSQL.
4. FastAPI enforces backend authorization based on role and resource ownership.

The frontend obtains a valid Clerk session token. The frontend includes this token in the HTTP Authorization header using Bearer authentication. The backend then validates the token signature and claims using the appropriate Clerk verification mechanism.

The backend must not trust user-supplied identifiers from the frontend without server-side validation. For example, a user-provided user_id or item_id is treated as untrusted input until the backend verifies the authenticated session and checks the resource access rules.

### 4.2 Authorization Model

Authorization is enforced in the backend using:

- user role checks
- resource ownership checks
- claim-participation checks
- administrator review permissions
- operation-specific authorization rules

Examples:

- Students can manage their own reports and claims.
- Administrators can review item reports, claims, and claim status transitions.
- Only authorized users can read or send private claim messages.
- Item status changes are restricted to valid administrators or authorized workflows.

### 4.3 Authentication and Authorization Failure

The API should differentiate between:

- authentication failure: invalid or missing token
- authorization failure: token valid, but operation not permitted
- validation error: malformed or incomplete request
- resource not found: entity does not exist or is not visible
- business conflict: invalid state transition or duplicate action

This distinction supports security and debugging without exposing internal details.

### 4.4 Clerk Identity and Local User Profile

Clerk is the source of identity, while the local PostgreSQL users table stores the application profile. The backend maps the verified Clerk identity to the local application user row using the external Clerk user identifier. The local user record stores the application role, status, and user-scoped metadata. This ensures that the system is not dependent on raw browser state or frontend identity claims.

> (assumed) The exact mapping logic for Clerk identity to the local user profile remains to be validated during implementation.

---

## 5. User Roles and Permission Matrix

The system defines two primary roles:

- `student`: Standard campus user authenticated through Clerk.
- `administrator`: Campus staff member authorized for moderation, claim review, and item management. Assigned exclusively through an administrator invitation (created on the Administrators page, or for the first administrator with `python -m app.cli create-admin --email <email>`) or direct database administration, never through user-controlled client requests or public Clerk metadata.

| Resource / Action | Student | Administrator |
|---|---|---|
| View own profile (`/users/me`) | Yes | Yes |
| Update own profile name (`PATCH /users/me`) | Yes (first/last name only) | Yes (first/last name only) |
| Search users (`GET /users?q=` name, email or student ID) | No | Yes |
| Verify a student ID (`PATCH /users/{id}/student-id-verification` `{verified}`) | No | Yes (not own) |
| Correct or free a student ID (`PATCH /users/{id}/student-id` `{student_id: "digits" or null}`) | No | Yes (not own) |
| Submit found/missing report (`POST /reports`) | Yes | Yes |
| Cancel own pending report (`PATCH /reports/{id}/cancel`) | Yes (own report only) | No |
| Upload photo to report (`POST /reports/{id}/photos`) | Yes (own report only) | Yes |
| Browse public items (`GET /items`, `GET /items/search`) | Yes (active items only) | Yes (all item statuses) |
| Retrieve item details (`GET /items/{id}`) | Yes (active items only) | Yes (all items) |
| Manually record found item (`POST /items`) | No | Yes |
| Update item details / status (`PATCH /items/{id}`) | No | Yes |
| Submit claim (`POST /claims`) | Yes (active items only) | No |
| Withdraw own claim (`PATCH /claims/{id}/withdraw`) | Yes (own claim only) | No |
| View own claims (`GET /users/me/claims`) | Yes | Yes |
| View item claims queue (`GET /items/{id}/claims`) | **No (Forbidden / IDOR protection)** | **Yes** |
| Review / approve / reject report (`PATCH /reports/{id}/review`) | No | Yes |
| Review / approve / reject claim (`PATCH /claims/{id}/review`) | No | Yes |
| Access private claim messages (`/claims/{id}/messages`) | Yes (claimant only) | Yes (authorized staff) |
| Send private claim message (`/claims/{id}/messages`) | Yes (claimant only) | Yes (authorized staff) |
| View claim status history (`/claims/{id}/status-history`) | Yes (redacted, no staff notes) | Yes (full audit notes) |
| Send the pickup QR through the claim messages (`POST /claims/{id}/handover/send`) | No | Yes (not on their own claim) |
| View own pickup QR (`GET /claims/{id}/handover`) | Yes (own claim; receives the code) | Status only, never the code |
| Scan a pickup QR and review the claim (`POST /handover/scan`) | No | Yes (not on their own claim) |
| Confirm a QR handover (`POST /claims/{id}/handover/confirm`) | No | Yes (not on their own claim; ID check required) |
| Manual handover fallback (`PATCH /items/{id}/status` to `resolved`) | No | Yes (ID check and reason required) |
| Informational QR reference card (legacy, `GET /claims/{id}/qr`) | Yes (own claim only) | Yes |
| In-app unread-message notifications and inbox (`/notifications`, `/conversations`) | Yes (own claims) | Yes (claimants' replies) |
| Receive email notifications via Resend | Yes | Yes |

---

## 6. API Module and Endpoint Inventory

The API is organized into modular router groups under `/api/v1`:

### 6.1 Authentication and User Profile

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/auth/me` | GET | Return authenticated user context and resolve local profile | Student, Administrator |
| `/api/v1/users/me` | GET | Return the current application profile | Student, Administrator |
| `/api/v1/users/me` | PATCH | Update own `first_name` and `last_name` (the only editable fields; email, role, student ID and status are never accepted) | Student, Administrator |
| `/api/v1/users/me` | DELETE | Delete own account: personal data is anonymised, pending claims/reports are closed, the Clerk identity is deleted (best effort). Refused (409) while a claim is approved and awaiting pickup; refused (403) for administrators | Student |
| `/api/v1/users/{user_id}/status` | PATCH | Deactivate or reactivate an account (`{"is_active": bool}`); deactivation withdraws pending claims and cancels pending reports. An administrator cannot change their own status. Deactivating an administrator follows the last-administrator rule of `/admin/administrators`: 409 if no active administrator would remain, also under concurrent requests. Audited (`user_deactivated`, `admin_deactivated`, ...) | Administrator |
| `/api/v1/users` | GET | Retrieve user directory (administrative view) | Administrator |
| `/api/v1/users/{user_id}` | GET | Retrieve specific user profile | Administrator or self |

### 6.2 Item Management

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/items` | GET | Retrieve item listings with filters and pagination (Students: active only; Admins: all) | Student, Administrator |
| `/api/v1/items` | POST | Manually create a canonical item turned in directly to staff | Administrator |
| `/api/v1/items/{item_id}` | GET | Retrieve item details (Students: active only) | Student, Administrator |
| `/api/v1/items/{item_id}` | PATCH | Update canonical item metadata | Administrator |
| `/api/v1/items/{item_id}/status` | PATCH | Update item status (`active`, `claimed`, `resolved`, `archived`) | Administrator |
| `/api/v1/items/{item_id}/photos` | GET | Retrieve item photos with short-lived Supabase Storage signed URLs | Student, Administrator |

### 6.3 Found and Missing Item Reporting

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/reports` | POST | Submit found/missing report (supports multipart photo upload) | Student, Administrator |
| `/api/v1/reports` | GET | Retrieve submitted reports queue | Administrator |
| `/api/v1/reports/{report_id}` | GET | Retrieve report details | Administrator, or submitting user |
| `/api/v1/users/me/reports` | GET | Retrieve the authenticated user’s submitted reports | Student, Administrator |
| `/api/v1/reports/{report_id}` | PATCH | Update editable report fields (while pending) | Submitting user, Administrator |
| `/api/v1/reports/{report_id}/cancel` | PATCH | Cancel user-submitted report before review | Submitting user |
| `/api/v1/reports/{report_id}/photos` | POST | Attach additional photo to submitted report | Submitting user, Administrator |
| `/api/v1/reports/{report_id}/review` | PATCH | Approve or reject report (promotes found report to item) | Administrator |

### 6.4 Search and Filtering

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/items/search` | GET | Search items by keyword, category, location (enforces active-only for students) | Student, Administrator |
| `/api/v1/items` | GET | Filter catalog listings with query parameters | Student, Administrator |

### 6.5 Claim Submission and Verification

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/claims` | POST | Submit ownership claim against an active item | Student |
| `/api/v1/users/me/claims` | GET | Retrieve authenticated student’s claims | Student |
| `/api/v1/claims/{claim_id}` | GET | Retrieve claim details (omits internal staff review notes for students) | Claimant Student, Administrator |
| `/api/v1/claims/{claim_id}/withdraw` | PATCH | Voluntarily withdraw pending claim | Claimant Student |
| `/api/v1/items/{item_id}/claims` | GET | Retrieve all competing claims for an item | **Administrator strictly** |
| `/api/v1/claims/{claim_id}/review` | PATCH | Approve or reject claim (atomic resolution of competing claims) | Administrator |
| `/api/v1/claims/{claim_id}/status-history` | GET | Retrieve claim audit history (internal notes redacted for students) | Claimant Student, Administrator |

### 6.6 Private Claim Communication

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/claims/{claim_id}/messages` | GET | Retrieve private message thread for claim | Claimant Student, Administrator |
| `/api/v1/claims/{claim_id}/messages` | POST | Send message in claim conversation | Claimant Student, Administrator |

### 6.7 Item Photo Management

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/items/{item_id}/photos` | POST | Upload a photo directly to a canonical item | Administrator |
| `/api/v1/items/{item_id}/photos/{photo_id}` | GET | Retrieve photo metadata and signed URL | Student, Administrator |
| `/api/v1/items/{item_id}/photos/{photo_id}` | DELETE | Remove an item photo | Administrator |
| `/api/v1/items/{item_id}/photos/{photo_id}/primary`| PATCH | Set photo as primary catalog image | Administrator |

### 6.8 QR Handover (DEV-106 / DEV-108)

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/claims/{claim_id}/handover` | GET | State of the claim's pickup QR (`not_sent`, `active`, `expired`, `revoked`, `redeemed`, `inactive`). `qr_token` is present only for the claimant and only while `active` | Claimant Student, Administrator |
| `/api/v1/claims/{claim_id}/handover/send` | POST | Create a new signed QR, revoke the previous one, post it in the claim's message thread, e-mail the claimant | Administrator |
| `/api/v1/handover/scan` | POST | Look up what a scanned code belongs to. Read-only: never releases the item | Administrator |
| `/api/v1/claims/{claim_id}/handover/confirm` | POST | Confirm the handover with the scanned code. Requires `id_verified: true` | Administrator |
| `/api/v1/items/{item_id}/status` | PATCH | Manual fallback: `resolved` needs `id_verified: true` and a `note` (the reason) | Administrator |
| `/api/v1/features` | GET | Server switches for the UI (`pickup_pin`) | Any signed-in user |
| `/api/v1/claims/{claim_id}/qr` | GET | Legacy informational reference card (not used for handover) | Claimant Student, Administrator |

Legacy, available while `PICKUP_PIN_ENABLED=true` (the default during the transition; `false` makes them answer 404):

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/claims/{claim_id}/pickup-pin` | GET | Pickup PIN state (never the PIN) | Claimant Student, Administrator |
| `/api/v1/claims/{claim_id}/pickup-pin` | POST | Generate (or replace) the pickup PIN; returns it once | Claimant Student |
| `/api/v1/claims/{claim_id}/pickup-pin/verify` | POST | Verify the PIN and record the handover | Administrator |

> **Scope Note:** The QR handover is the primary workflow (section 20). It replaces the earlier plan for a single-step `POST /api/v1/claims/redeem`: scanning and confirming are two separate calls so that a scan can never release an item. There is no `/claims/redeem` endpoint.

### 6.9 Email Notification

The notification feature is implemented as a backend service integration rather than a public user-facing API. Resend is called by the backend after relevant events occur. No direct frontend endpoint is required for Resend communication.

Email is the main channel. In-app notifications cover one event only, unread claim messages:

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/api/v1/notifications` | GET | Conversations with unread messages and the total unread count | Any signed-in user |
| `/api/v1/conversations` | GET | The Messages inbox, one conversation per claim (paginated; unread first, then latest activity) | Any signed-in user |

A student sees conversations on their own claims and is notified of staff messages. An administrator sees conversations on other people's claims and is notified of claimant messages. The unread position is stored per user and per claim (`claim_thread_reads`) and moves forward when the user opens the thread. Message previews carry the message text only: the pickup QR code is never part of a message.

### 6.10 Service Health and Root

These routes need no authentication. The ones under `/api/v1` pass the per-address rate limit; `/` and `/health` do not.

| Endpoint | Method | Purpose | Roles |
|---|---|---|---|
| `/` | GET | Welcome message with the API docs path (`null` when `/docs` is disabled in staging and production) and the health path | Public |
| `/health` | GET | Liveness for proxies and container checks, outside the `/api/v1` prefix. Returns `{status: "healthy", service}` | Public |
| `/api/v1/health` | GET | Liveness. Returns `{status: "healthy", version, environment, timestamp}` | Public |
| `/api/v1/health/ready` | GET | Readiness. 200 `{status: "ready"}` when the database answers within `READINESS_TIMEOUT_SECONDS`, otherwise 503 `{status: "unavailable"}` | Public |

Swagger UI, ReDoc and `openapi.json` are served under `/api/v1/` only when `ENVIRONMENT` is not `staging` or `production`.

---

## 7. Detailed Endpoint Specifications

### 7.1 Authentication and Current User

| Field | Description |
|---|---|
| Endpoint | /api/v1/auth/me |
| HTTP Method | GET |
| Purpose | Returns the authenticated user identity and application profile |
| Authentication | Required |
| Allowed Roles | Student, Administrator |
| Request Parameters | None |
| Request Schema | None |
| Response | Authenticated user summary |
| Success Status | 200 OK |
| Error Statuses | 401 Unauthorized, 500 Internal Server Error |

### 7.2 Item Listing and Search

| Field | Description |
|---|---|
| Endpoint | /api/v1/items |
| HTTP Method | GET |
| Purpose | Lists records with filters and pagination. Backend automatically filters `item_status = 'active'` for students; administrators may filter by any status |
| Authentication | Required |
| Allowed Roles | Student, Administrator |
| Request Parameters | Query string: category, status (admin only), location, keyword, page, page_size, sort |
| Request Schema | Query parameters only |
| Response | Paginated list of item summaries (students only see active catalog items) |
| Success Status | 200 OK |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 500 Internal Server Error |

### 7.3 Found/ Missing Item Report Submission

| Field | Description |
|---|---|
| Endpoint | /api/v1/reports |
| HTTP Method | POST |
| Purpose | Creates a missing-item or found-item report, with optional initial photograph upload |
| Authentication | Required |
| Allowed Roles | Student, Administrator |
| Request Format | `multipart/form-data` |
| Request Schema | `report_type` (`found` or `missing`), `title`, `description`, `location`, `reported_date`, optional `photo` (file, max 5 MB, JPEG/PNG/WebP) |
| Behavior | Stores report in `item_reports` (status: `pending_review`). If photo is provided, validates magic bytes, uploads to storage, and stores metadata in `item_photos` linked via `report_id = report.id, item_id = NULL` |
| Response | Created report record with attached photo metadata |
| Success Status | 201 Created |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 413 Content Too Large, 415 Unsupported Media Type, 422 Unprocessable Entity, 500 Internal Server Error |

### 7.3b Direct Manual Item Creation

| Field | Description |
|---|---|
| Endpoint | /api/v1/items |
| HTTP Method | POST |
| Purpose | Allows administrators to directly record physical found items turned in to campus desks |
| Authentication | Required |
| Allowed Roles | **Administrator strictly** |
| Request Schema | `title`, `category`, `description`, `location_found_or_lost`, `found_date` |
| Behavior | Directly creates canonical `items` record with `item_status = 'active'` |
| Response | Created canonical item record |
| Success Status | 201 Created |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 422 Unprocessable Entity |

### 7.4 Claim Submission

| Field | Description |
|---|---|
| Endpoint | /api/v1/claims |
| HTTP Method | POST |
| Purpose | Submits an ownership claim against an active canonical item |
| Authentication | Required |
| Allowed Roles | Student |
| Request Schema | `item_id`, `claim_message` |
| Behavior | Validates target item is `active`. Checks that student does not already have an active/pending claim on this item. Creates claim with status `pending_review`. Multiple students may submit claims against the same item |
| Response | Created claim record |
| Success Status | 201 Created |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found (item not active/found), 409 Conflict (duplicate active claim), 422 Unprocessable Entity |

### 7.5 Claim Review and Competing Claims Resolution

| Field | Description |
|---|---|
| Endpoint | /api/v1/claims/{claim_id}/review |
| HTTP Method | PATCH |
| Purpose | Approves or rejects a claim. Approving a claim atomically resolves competing claims |
| Authentication | Required |
| Allowed Roles | **Administrator strictly** |
| Request Parameters | Path param: `claim_id`; body: `decision` (`approved` or `rejected`), `review_note` (internal audit rationale) |
| Behavior | In an atomic transaction with pessimistic locking (`SELECT ... FOR UPDATE` on `items`):<br>1. Updates target claim status to `approved` or `rejected`.<br>2. If approved: updates item status to `claimed`, and automatically updates all other pending claims on that item to `rejected` (with note `'Competing claim approved'`).<br>3. Records entries in `claim_status_history`.<br>If another admin approved a competing claim first, returns 409 Conflict |
| Response | Updated claim record and verification outcome |
| Success Status | 200 OK |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 409 Conflict (item already claimed), 422 Unprocessable Entity |

### 7.5b Item Claims Queue

| Field | Description |
|---|---|
| Endpoint | /api/v1/items/{item_id}/claims |
| HTTP Method | GET |
| Purpose | Lists all claims submitted against a specific item for administrative evaluation |
| Authentication | Required |
| Allowed Roles | **Administrator strictly (Students receive 403 Forbidden for IDOR protection)** |
| Response | List of all submitted claims and claimant verification messages |
| Success Status | 200 OK |
| Error Statuses | 401 Unauthorized, 403 Forbidden, 404 Not Found |

### 7.5c Claim Status History

| Field | Description |
|---|---|
| Endpoint | /api/v1/claims/{claim_id}/status-history |
| HTTP Method | GET |
| Purpose | Retrieves lifecycle status transition audit trail for a claim |
| Authentication | Required |
| Allowed Roles | Student (claimant only), Administrator |
| Field-Level Authorization | **For Students:** Returns `previous_status`, `new_status`, `changed_at` (internal staff review notes are omitted/redacted).<br>**For Administrators:** Returns full audit record including staff `note` |
| Success Status | 200 OK |
| Error Statuses | 401 Unauthorized, 403 Forbidden (not owner/admin), 404 Not Found |

### 7.6 Private Message Submission

| Field | Description |
|---|---|
| Endpoint | /api/v1/claims/{claim_id}/messages |
| HTTP Method | POST |
| Purpose | Sends a message in an authorized claim thread |
| Authentication | Required |
| Allowed Roles | Student (claimant only), Administrator |
| Request Parameters | Path param: claim_id; body: content |
| Request Schema | content |
| Response | Created message record |
| Success Status | 201 Created |
| Error Statuses | 401 Unauthorized, 403 Forbidden (not claim owner/admin), 404 Not Found, 422 Unprocessable Entity |

### 7.7 Item Photo Upload

| Field | Description |
|---|---|
| Endpoint | /api/v1/items/{item_id}/photos |
| HTTP Method | POST |
| Purpose | Uploads and stores photo metadata directly attached to a canonical item |
| Authentication | Required |
| Allowed Roles | **Administrator** |
| Request Parameters | Path param: item_id; multipart form data |
| Request Schema | file, optional is_primary |
| Response | Photo metadata record including temporary signed URL |
| Success Status | 201 Created |
| Error Statuses | 400 Bad Request, 401 Unauthorized, 403 Forbidden, 413 Content Too Large, 415 Unsupported Media Type, 422 Unprocessable Entity |

---

## 8. Request and Response Schemas

The following schemas illustrate representative examples. They are not implementation code and should align with the database design and role model.

### 8.1 User Profile Response Example

```json
{
  "id": "2f4b1d8a-6f8b-449d-b0ae-fd6d2d2f8d53",
  "clerk_user_id": "user_21Hj7c7Q4p4b8f7E1d0r",
  "email": "student@campus.edu",
  "role": "student",
  "is_active": true,
  "created_at": "2026-11-05T10:00:00Z",
  "updated_at": "2026-11-05T10:00:00Z"
}
```

### 8.2 Found-Item Report Submission Request Example

```json
{
  "report_type": "found",
  "title": "Blue Water Bottle Found",
  "description": "Blue stainless steel water bottle found near the library entrance.",
  "location": "Library Entrance",
  "reported_date": "2026-11-05",
  "category": "bottles"
}
```

### 8.3 Missing-Item Report Submission Request Example

```json
{
  "report_type": "missing",
  "title": "Missing Smartphone",
  "description": "Black smartphone reported missing near the engineering building.",
  "location": "Engineering Building",
  "reported_date": "2026-11-05",
  "category": "phone"
}
```

### 8.4 Item Search Response Example

```json
{
  "items": [
    {
      "id": "d88cfe3b-2b3d-44a2-bbe5-f7bc1be9c2c3",
      "title": "Black Smartphone",
      "category": "phone",
      "item_status": "active",
      "location_found_or_lost": "Engineering Building",
      "description": "Black smartphone reported missing.",
      "updated_at": "2026-11-05T10:10:00Z"
    }
  ],
  "page": 1,
  "page_size": 20,
  "total": 1
}
```

### 8.5 Claim Submission Request Example

```json
{
  "item_id": "d88cfe3b-2b3d-44a2-bbe5-f7bc1be9c2c3",
  "claim_message": "This phone matches the one I lost near Engineering Building. It has a black case and a cracked corner."
}
```

### 8.6 Claim Approval / Rejection Example (Admin Request)

```json
{
  "decision": "approved",
  "review_note": "Claimant accurately verified the custom lock-screen wallpaper and described the exact screen scratch."
}
```

### 8.6b Claim Status History Response Examples (Field-Level Authorization)

**Public Student View (`ClaimStatusHistoryPublicResponse`):**
```json
[
  {
    "id": "7a3f4e21-0b5c-4d8e-9f1a-6c2e8b4a9d11",
    "claim_id": "4e53f3a8-a993-4d18-a7ba-35d5d0d0f4d7",
    "previous_status": "pending_review",
    "new_status": "approved",
    "changed_at": "2026-11-05T10:18:00Z"
  }
]
```
*(Notice: `note` containing internal staff review comments is omitted from the public student response).*

**Administrator View (`ClaimStatusHistoryAdminResponse`):**
```json
[
  {
    "id": "7a3f4e21-0b5c-4d8e-9f1a-6c2e8b4a9d11",
    "claim_id": "4e53f3a8-a993-4d18-a7ba-35d5d0d0f4d7",
    "previous_status": "pending_review",
    "new_status": "approved",
    "changed_by_user_id": "2f4b1d8a-6f8b-449d-b0ae-fd6d2d2f8d53",
    "changed_at": "2026-11-05T10:18:00Z",
    "note": "Claimant accurately verified the custom lock-screen wallpaper and described the exact screen scratch."
  }
]
```

### 8.7 Claim Message Submission Example

```json
{
  "content": "Please confirm the item color and location so I can verify ownership."
}
```

### 8.8 Photo Upload Response Example (with signed URL)

```json
{
  "id": "a4cf61aa-92d2-4d74-b9b0-2a9b68d4b8c5",
  "item_id": "d88cfe3b-2b3d-44a2-bbe5-f7bc1be9c2c3",
  "report_id": null,
  "s3_object_key": "items/d88cfe3b-2b3d-44a2-bbe5-f7bc1be9c2c3/photos/a4cf61aa.jpg",
  "presigned_url": "https://<project-ref>.supabase.co/storage/v1/object/sign/campus-lost-and-found/items/d88cfe3b/a4cf61aa.jpg?token=...",
  "original_filename": "photo-1.jpg",
  "mime_type": "image/jpeg",
  "file_size_bytes": 184224,
  "is_primary": true,
  "uploaded_at": "2026-11-05T10:15:00Z"
}
```

### 8.9 QR Handover Response Examples

`GET /api/v1/claims/{claim_id}/handover`, as the claimant:

```json
{
  "claim_id": "4e53f3a8-a993-4d18-a7ba-35d5d0d0f4d7",
  "state": "active",
  "token_id": "0c2f7e0a-5d0b-4a9a-9f55-7d9a0a2bd1c1",
  "issued_at": "2026-11-05T10:20:00Z",
  "expires_at": "2026-11-08T10:20:00Z",
  "qr_token": "CLF2.Zk3o8m1cQ0q2b9Yw4n6mFA.1794133200.Qm9hY2hvbmd...<signature>"
}
```

The same call as an administrator returns `"qr_token": null`. `qr_token` is never part of a message, notification, e-mail, inbox preview or log line.

`POST /api/v1/handover/scan` with `{"token": "CLF2...."}` returns what staff review before confirming (nothing is changed):

```json
{
  "token_id": "0c2f7e0a-5d0b-4a9a-9f55-7d9a0a2bd1c1",
  "claim_id": "4e53f3a8-a993-4d18-a7ba-35d5d0d0f4d7",
  "claim_status": "approved",
  "expires_at": "2026-11-08T10:20:00Z",
  "item": { "id": "d88cfe3b-...", "title": "Dell laptop", "category": "electronics", "location_found_or_lost": "canteen" },
  "claimant": { "id": "...", "email": "student@campus.edu", "first_name": "Del", "last_name": "Noval", "student_id": "2024000111" }
}
```

`POST /api/v1/claims/{claim_id}/handover/confirm` with `{"token": "CLF2....", "id_verified": true}` returns `{ "claim": {...}, "item_status": "resolved", "confirmed_at": "..." }`.

Refusals use the standard error envelope with `error.details.reason`: `invalid` (400), `id_not_verified` (422), `already_redeemed` (409), `revoked` (409), `claim_not_eligible` (409), `expired` (410), `own_claim` (403).

---

## 9. HTTP Status Codes and Error Handling

The REST API should use a consistent set of HTTP status codes and a uniform error response shape.

| Status Code | Meaning |
|---|---|
| 200 OK | Successful request returning data |
| 201 Created | Resource created successfully |
| 204 No Content | Successful request with no response body |
| 400 Bad Request | Malformed or invalid request |
| 401 Unauthorized | Missing or invalid token |
| 403 Forbidden | Authenticated user lacks permission |
| 404 Not Found | Target resource not found or not visible |
| 409 Conflict | Business rule conflict or duplicate operation |
| 413 Content Too Large | Uploaded file exceeds allowed size |
| 415 Unsupported Media Type | Invalid or disallowed file type |
| 422 Unprocessable Entity | Structured validation error |
| 429 Too Many Requests | Rate limit triggered |
| 500 Internal Server Error | Unhandled server-side error |
| 503 Service Unavailable | Dependency failure or temporary outage |

### 9.1 Error Response Format

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to access this claim.",
    "details": {
      "resource": "claim",
      "resource_id": "4e53f3a8-a993-4d18-a7ba-35d5d0d0f4d7"
    }
  }
}
```

### 9.2 Error Semantics

- Authentication errors: missing or invalid token
- Authorization errors: token valid but operation not permitted
- Validation errors: malformed JSON, wrong field type, or invalid values
- Business conflicts: duplicate claim, invalid status transition, incompatible operation
- Not found errors: entity does not exist or is outside access scope

Sensitive internals such as stack traces, database errors, or Supabase service role key must not be exposed to clients.

---

## 10. API Security Requirements

The API must incorporate both application-layer and transport-layer security controls.

### 10.1 Clerk Token Verification

FastAPI must verify the bearer token against Clerk using the appropriate verification mechanism. This check occurs before any business logic or database access. The backend resolves the authenticated user and then performs authorization checks.

### 10.2 Role-Based Access Control

The backend must enforce role checks for protected routes. Student and administrator roles should be mapped to the local users table and verified at runtime from the authenticated session context.

### 10.3 Resource Ownership and BOLA / IDOR Prevention

The API must validate resource ownership for all user-specific resources. Examples include:

- student claims that belong to the current user
- private claim conversations limited to authorized participants
- item review endpoints available only to administrators

Direct object references must never be treated as sufficient authorization. Ownership and role checks must be server-side and enforced before any database read or mutation.

### 10.4 Pydantic Validation

All incoming payloads should be validated using Pydantic to ensure data types, required fields, and allowed values are correct before they enter the application layer.

### 10.5 File Upload Validation

Photo uploads must be validated before they are stored:

- allowed MIME type
- size limit
- content validation where appropriate
- authenticated request context
- authorization check for the target item

### 10.6 Network and Operational Security

- HTTPS only for production traffic
- secure environment variable management for all secrets
- CORS restricted to authorized origins
- rate limiting for repeated request patterns where appropriate
- no secret credentials exposed to the frontend

### 10.7 Private Claim Protection

Private claim conversations should be accessible only to participants or authorized administrators. Public endpoints must not reveal private message payloads to unrelated users.

### 10.8 Administrative Endpoint Protection

Administrative endpoints must require both role validation and explicit authorization checks. Route hiding in the frontend is not a security control and must not be treated as a substitute for backend enforcement.

---

## 11. API Sequence Diagrams

### 11.1 Clerk Authentication and Authenticated API Request

```mermaid
sequenceDiagram
    actor User
    participant Frontend as React Frontend
    participant Clerk as Clerk
    participant API as FastAPI Backend
    participant DB as PostgreSQL

    User->>Frontend: Sign in
    Frontend->>Clerk: Request session token
    Clerk-->>Frontend: Return token
    Frontend->>API: GET /api/v1/auth/me with Authorization: Bearer
    API->>Clerk: Verify token signature and claims
    API->>DB: Load local user profile
    API-->>Frontend: Return authenticated user context
```

### 11.2 Found-Item Report Submission and Promotion Workflow

```mermaid
sequenceDiagram
    actor Student
    participant Frontend as React Frontend
    participant API as FastAPI Backend
    participant S3 as Supabase Storage
    participant DB as PostgreSQL
    actor Admin as Administrator

    Student->>Frontend: Submit found-item report with image
    Frontend->>API: POST /api/v1/reports (multipart/form-data)
    API->>API: Authenticate student & validate image bytes
    API->>S3: Upload image to the private bucket
    S3-->>API: Return s3_object_key
    API->>DB: Save report and item_photos (report_id = report.id, item_id = NULL)
    API-->>Frontend: 201 Created (report & photo metadata)

    Admin->>Frontend: Review submitted report queue
    Frontend->>API: PATCH /api/v1/reports/{id}/review (decision: approved)
    API->>API: Authenticate & authorize admin
    Note over API,DB: Atomic Database Transaction
    API->>DB: 1. Insert canonical items row (status: active)
    API->>DB: 2. Update item_photos: SET item_id = item.id, report_id = NULL
    API->>DB: 3. Update item_reports: SET item_id = item.id, report_status = approved
    DB-->>API: Commit successful
    API-->>Frontend: 200 OK (report approved, item active)
```

### 11.3 Item Search and Filtering

```mermaid
sequenceDiagram
    actor User
    participant Frontend as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL

    User->>Frontend: Enter search filters
    Frontend->>API: GET /api/v1/items?category=...&keyword=...
    API->>API: Authenticate & apply role visibility filter (Students: active only)
    API->>DB: Query filtered item records
    DB-->>API: Return item result set
    API-->>Frontend: Return paginated results (with signed URLs)
```

### 11.4 Student Claim Submission

```mermaid
sequenceDiagram
    actor Student
    participant Frontend as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL

    Student->>Frontend: Submit claim for active item
    Frontend->>API: POST /api/v1/claims
    API->>API: Authenticate user & check no active claim exists for student on item
    API->>DB: Save claim record (status: pending_review)
    API-->>Frontend: Return claim confirmation (201 Created)
```

### 11.5 Administrator Claim Review and Competing Claims Resolution

```mermaid
sequenceDiagram
    actor Admin as Administrator
    participant Frontend as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL

    Admin->>Frontend: View item claims queue
    Frontend->>API: GET /api/v1/items/{item_id}/claims (Admin only)
    API->>DB: Load all submitted claims for item
    API-->>Frontend: 200 OK (competing claims list)

    Admin->>Frontend: Approve selected claim
    Frontend->>API: PATCH /api/v1/claims/{claim_id}/review (decision: approved)
    API->>API: Verify admin role
    Note over API,DB: Atomic Transaction with Pessimistic Lock
    API->>DB: SELECT item FOR UPDATE
    API->>DB: 1. Update target claim: status = approved, resolved_at = now
    API->>DB: 2. Update item: status = claimed
    API->>DB: 3. Update competing pending claims: status = rejected
    API->>DB: 4. Insert audit rows into claim_status_history
    DB-->>API: Transaction committed
    API-->>Frontend: 200 OK (claim approved, item claimed)
```

### 11.6 Private Claim Communication

```mermaid
sequenceDiagram
    actor Student
    participant Frontend as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    actor Admin as Administrator

    Student->>Frontend: Open claim thread
    Frontend->>API: GET /api/v1/claims/{claim_id}/messages
    API->>API: Verify user is claimant student or admin (IDOR check)
    API->>DB: Load authorized messages
    API-->>Frontend: Return messages

    Student->>Frontend: Send message
    Frontend->>API: POST /api/v1/claims/{claim_id}/messages
    API->>DB: Save message in claim thread
    API-->>Frontend: Confirmation (201 Created)
```

### 11.7 Resend Email Notification

```mermaid
sequenceDiagram
    participant API as FastAPI Backend
    participant Resend as Resend
    participant User as Recipient

    API->>API: Determine notification event
    API->>Resend: Send email payload (omits internal staff notes)
    Resend-->>API: Delivery status
    Resend-->>User: Deliver notification email
```

### 11.8 QR Handover

```mermaid
sequenceDiagram
    actor Admin
    actor Student
    participant API as FastAPI Backend
    participant DB as PostgreSQL

    Admin->>API: POST /claims/{id}/handover/send
    API->>API: Check admin, claim approved, not own claim; lock item then claim
    API->>DB: Revoke open token, insert new token, insert 'handover_qr' message
    API-->>Student: E-mail "your QR is ready" (no code)
    Student->>API: GET /claims/{id}/handover
    API-->>Student: qr_token (claimant only)
    Student->>Admin: Shows QR code and student ID at the desk
    Admin->>API: POST /handover/scan {token}
    API->>API: Verify signature, then look up the handle
    API-->>Admin: Item and claimant details (read-only)
    Admin->>Admin: Checks the physical ID
    Admin->>API: POST /claims/{id}/handover/confirm {token, id_verified: true}
    API->>DB: Lock item, claim, token; conditional UPDATE redeemed_at; close claim, resolve item
    API-->>Admin: Claim closed, item resolved
```

---

## 12. Backend Router Organization

The FastAPI backend should be organized into routers by domain and responsibility. This keeps the API modular and consistent with the system architecture.

| Router | Responsibility |
|---|---|
| auth | Clerk session validation, current user resolution |
| users | user profile retrieval and profile updates |
| items | item listing, detail retrieval, and item status management |
| reports | report submission, review, and retrieval |
| claims | claim creation, retrieval, status review, and status history |
| claim_messages | private claim communication |
| photos | item photo upload, metadata retrieval, and deletion |
| qr_codes | QR generation and retrieval for verified claims |

### 12.1 Router Responsibilities

- Routers handle HTTP concerns and route responsibilities.
- Schemas define request and response models used by the router.
- Service layer functions implement business logic and orchestration.
- SQLAlchemy models provide database access contracts.
- Database dependencies abstract connection and session access.
- Authentication dependencies verify Clerk tokens and authenticated user state.
- Authorization dependencies enforce role and ownership rules.

This separation supports maintainability and keeps the API consistent with the layered architecture.

---

## 13. Pagination, Search, and Filtering

The item listing and search workflows should support query parameters instead of creating a separate endpoint for every filter combination.

### 13.1 Search and Filtering Parameters

| Parameter | Type | Purpose |
|---|---|---|
| keyword | string | Free text: matches title, description, location (so room numbers work) and category. Students never match the free text of sensitive items |
| category | string | Filter by item category |
| status | string | Filter by item status |
| location | string | Substring filter on the found location. Students never match sensitive items |
| found_from, found_to | date (YYYY-MM-DD) | Inclusive range on `found_date`. `found_from` after `found_to` is a 422 |
| page | integer | Page index |
| page_size | integer | Number of records per page |
| sort | string | Sorting direction or field |

The API should return paginated results with metadata such as total count and page number. Request validation should reject invalid pagination values.

### 13.2 Filtering Rules

- use query parameters for common filter combinations
- keep the route base path stable across common search variants
- restrict search to authorized item visibility
- support pagination for potentially large item catalogs

---

## 14. External Service Integrations

### 14.1 Clerk

Clerk is used for authentication and identity management. The backend verifies the token and resolves the authenticated user. The local PostgreSQL users table stores the application profile. Clerk does not replace internal role-based authorization.

### 14.2 Supabase Storage

The backend uploads files to Supabase Storage and stores metadata in PostgreSQL. The frontend never receives Supabase service role key and does not upload directly to storage in the proposed initial architecture.

### 14.3 Resend

Resend handles outbound email delivery. The backend triggers email sending after relevant business events such as claim review and item status transitions. No direct frontend email integration is used.

---

## 15. Established API Decisions and Scope Boundaries

The following API design decisions are formally resolved:

- **Pagination Defaults:** Defaults are set to `page = 1`, `page_size = 20`, maximum `page_size = 50`.
- **Status Filter Vocabularies:**
  - Reports: `pending_review`, `approved`, `rejected`, `cancelled`.
  - Items: `active`, `claimed`, `resolved`, `archived`.
  - Claims: `pending_review`, `approved`, `rejected`, `closed`, `withdrawn`.
- **Canonical Item Creation:** Approved found reports trigger transactional item creation and photo transfer. Direct manual item recording is supported via `POST /api/v1/items` (admin only).
- **Claim Review Endpoint:** Handled by unified endpoint `PATCH /api/v1/claims/{claim_id}/review` with payload `{"decision": "approved" | "rejected", "review_note": "..."}`.
- **Claims Authorization & IDOR Protection:** `GET /api/v1/items/{item_id}/claims` is strictly restricted to administrators. Students access only their own claims.
- **Internal Notes Redaction:** `GET /api/v1/claims/{claim_id}/status-history` redacts staff review notes for student callers using `ClaimStatusHistoryPublicResponse`.
- **Search Visibility:** Students are restricted to `item_status = 'active'`. Missing reports and claimed/resolved items are excluded.
- **Photo Delivery:** Photos are served via short-lived Supabase Storage signed URLs generated by the backend.
- **QR Handover:** Handover uses a signed QR that staff send through the claim's message thread. Scanning only retrieves the claim; release needs a separate confirmation with the physical ID check (section 20). The earlier decision to defer QR redemption is reversed.

---

## 16. Conclusion

This API design specification provides the proposed REST interface for the Item Finder / Campus Lost-and-Found Retrieval System. It is consistent with the system architecture and the database design and supports the core workflows of item reporting, search, claim submission, private communication, photo handling, and notification delivery.

The design preserves the separation of concerns across routers, schemas, services, and data access, while emphasizing backend enforcement of authentication, authorization, and resource ownership. It also clarifies how Clerk, Supabase Storage, and Resend integrate into the API workflow without introducing unsupported features or technologies.

The MVP described here is implemented. Descriptions of colour, brand or model belong in the free-text `description` field; the earlier `item_metadata` examples were removed because no schema, column or form ever used them.


## 17. Implementation Status and Deferred Scope

All endpoints in section 6 are implemented. Not implemented, by decision (Phase 2 or post-MVP): editable phone number, faculty role and workflows, classroom sweep intake, department routing, proxy pickup, a single-step `POST /claims/redeem`, a general in-app notification inbox (only unread claim messages are covered). No endpoint, field or role for these exists, and tests assert that.

### 17.1 Behaviour that goes beyond the sections above

- **Privacy shield (student responses).** For items whose category is an ID, wallet or document type (`items.is_sensitive`), students get no photos, and numbers of 6 or more digits in the title, description and location are replaced with `[hidden]`. The same masking applies to the item inside claim responses (`POST /claims`, `GET /claims/{id}`, `GET /users/me/claims`), to `item_title` in `GET /claims/{id}/qr`, and to e-mail bodies. For every item, e-mail addresses and phone-number-like digit groups are masked in student responses. Administrators see the stored text. The rules live in `backend/app/services/privacy.py`.
- **Search.** Sensitive items are excluded from student matches on `keyword` text, `location` and `sort=title` (sensitive items sort by category), so masked digits cannot be recovered through filters, counts or ordering. For all other found items and for other people's lost items, students match the masked text they are shown (`search_text`), so searching for part of a hidden phone number or e-mail address finds nothing. Staff, and the author of a lost report, search the stored text.
- **Lock timeout.** Claim review, new claims, reports, withdrawals and status changes wait at most `LOCK_TIMEOUT_SECONDS` (default 10) for a row lock. After that the request fails with 409 "Someone else is working on this right now. Refresh the page and try again." and changes nothing.
- **Uploads.** Photos are decoded and re-encoded server-side. Metadata (including GPS position) is removed, EXIF rotation is applied, and animated images keep only their first frame. Images over `MAX_IMAGE_PIXELS` (40 million) get 413 and undecodable files get 415. Request bodies are capped while streaming, so chunked uploads without `Content-Length` also get 413.
- **Audit log.** Report decisions, claim decisions, item creation, item edits and item status changes each write one `app.audit` log line (actor, resource ID, decision or status values, never notes or item text). Claims additionally keep `claim_status_history`.
- **Manual handover requirements.** `PATCH /items/{id}/status` with `resolved` now needs `id_verified: true` (the administrator checked the student's physical ID) and a `note` with the reason; otherwise 422 with `reason` `id_not_verified` or `reason_required`. The reason is stored in the staff-only status history and the audit line carries `via=manual`. Any open QR code of the claim is revoked.
- **Release of uncollected items.** `PATCH /items/{id}/status` with `active` on a claimed item revokes the approval (claim becomes `rejected`, claimant is e-mailed).
- **Limits.** Per-user caps on pending claims (10), pending reports (20) and photos per parent (8). Rate limits per account, per kind of action and per address (429 with `Retry-After`): see `docs/security-design.md` 20.5b.
- **Repeated submissions.** A found or lost report identical to an open one of the same person from the last 5 minutes is refused with 409, `details.reason` `duplicate_submission` and `details.resource_id` of the existing report. The photo is not compared. The frontend opens the existing report.
- **Contention.** When PostgreSQL gives up on a transaction because of another one (deadlock, serialization failure, lock timeout) the answer is 409 with `details.reason` `try_again`; nothing was saved. When no database connection is free within `DB_POOL_TIMEOUT_SECONDS` the answer is 503 with `Retry-After`.
- **Recovery.** A found item can be recovered for one lost report only. Marking a second report recovered with the same `matched_item_id` is refused with 409 `match_already_recovered`.
- **Message threads.** `GET /claims/{id}/messages` and `GET /lost-items/{id}/messages` return the newest 100 messages, oldest first. `limit` (1 to 100) and `before` (a message id of the same thread) read older ones.
- **Claims of an item.** `GET /items/{id}/claims` returns pending claims first, then the approved one, then the rest; at most 200 per call (`limit`, `offset`).
- **Request size.** Only multipart uploads may be as large as `MAX_UPLOAD_BYTES`; other bodies are limited to 128 KB (413). `page` is at most 10000 (422).

### 17.3 Administrator management (`/api/v1/admin/administrators`, administrators only)

| Method and path | Purpose |
|---|---|
| `GET /admin/administrators` | `{ administrators: [{id, email, first_name, last_name, is_active, created_at}], invitations: [{id, email, first_name, last_name, created_at, expires_at}] }` |
| `POST /admin/administrators` body `{first_name, last_name, email}` | Existing account with that email: promoted (200, `outcome: "promoted"`). Otherwise a Clerk invitation is created and an `admin_invitations` row recorded (201, `outcome: "invited"`, `email_sent`). 409 if already an administrator or already invited; 503 if Clerk refuses |
| `PATCH /admin/administrators/{user_id}` body `{action: "deactivate" \| "reactivate" \| "demote"}` | 409 if the change would leave no active administrator (also when it targets the caller); 404 if the user is not an administrator |
| `DELETE /admin/administrators/invitations/{invitation_id}` | Revoke a pending invitation (also revoked in Clerk, best effort) |

Provisioning rule (`GET /auth/me` on first sight of a Clerk user): administrator if the verified email has a pending, unexpired invitation (the first one is created with `docker compose exec backend python -m app.cli create-admin --email <email>`); otherwise student, and a student without a valid student ID (Clerk username `s` plus 6 to 10 digits) gets 403 and no account. An existing active student whose verified address later gets a pending invitation is promoted at their next authenticated request, and the invitation is marked used in the same transaction as the role change (never before the role is granted). Invitation and address are compared trimmed and lower-cased on both sides. The role is never read from Clerk. Every promote, demote, deactivate and reactivate writes an `app.audit` line.

### 17.2 Deferred from the MVP (see `product-manager-specification.md`)

Message attachments, read receipts, unread-message badges and system-event messages in the claim thread (DEV-107). Separate building, floor and room fields or pickers (DEV-103): the building list filters `location`, and rooms are found through the keyword search. The five items in the list above (faculty role, department routing, proxy pickup, automated QR redemption, notification inbox) are Phase 2 as before. PIN handover verification is built (section 19).

---

## 18. Planned Endpoints (not implemented)

Nothing in this section exists in the router. Calling any of it returns 404. These entries record scope decisions only.

### 18.1 `POST /api/v1/claims/redeem` (single-step QR redemption)

**Status: superseded.** Replaced by the two-step QR handover in section 20 (`POST /handover/scan`, then `POST /claims/{id}/handover/confirm`), so that scanning can never release an item. No `/claims/redeem` route exists.

### 18.2 PIN handover verification

**Status: implemented, legacy** (see section 19). Kept behind `PICKUP_PIN_ENABLED` while the QR handover is verified.

### 18.3 General in-app notification inbox

**Status: partly implemented.** Unread claim messages have `/notifications` and `/conversations` (section 6.9). Other events (report decisions, claim decisions) are still e-mail only.

---

## 19. Pickup PIN Handover Verification (DEV-106 / DEV-108) (legacy)

> **Legacy.** The QR handover (section 20) is the primary workflow. This PIN workflow stays available, unchanged, while `PICKUP_PIN_ENABLED=true` (the default during the transition) so it can serve as a rollback path. With `PICKUP_PIN_ENABLED=false` its three endpoints answer 404 and the PIN screens are hidden. The PIN tables and code are removed only by a later, separately approved migration (not `0008`, which adds the Lost Items tables).

### 19.1 Lifecycle

1. An administrator approves a claim. The item becomes `claimed`. No PIN exists yet, and administrators never see one.
2. The claimant calls `POST /claims/{claim_id}/pickup-pin`. The backend generates a 6-digit PIN with `secrets.randbelow`, stores only a salted scrypt digest keyed with `PICKUP_PIN_SECRET`, and returns the PIN once in the response. It cannot be read again; no status or retrieval endpoint contains it. Calling the endpoint again replaces the previous PIN in the same transaction, and the response says `replaced_previous: true`. The failed-attempt count and a running lockout carry over to the new PIN, so replacing a PIN gives no extra attempts, and a PIN issued during a lockout can only be used after the lockout ends (the response then has `state: "locked"`).
3. At the desk an administrator checks the student's ID and calls `POST /claims/{claim_id}/pickup-pin/verify` with the PIN the student reads out.
4. A correct PIN, in one transaction: consumes the PIN, sets the claim to `closed` (history note "Item handed over (pickup PIN verified)"), sets the item to `resolved`, and writes a `success` attempt. The response body and the e-mail are built before the commit, so a failure while building them rolls the whole handover back and the PIN stays usable. After the commit the audit line is written and the e-mail is queued. E-mail delivery is best-effort (bounded retries, no durable queue): a provider outage loses the notice but never changes or fails the handover.
5. A PIN works once. It expires `PICKUP_PIN_TTL_HOURS` (default 72) after issue. A claim that is no longer approved (revoked, manually handed over) refuses verification.

`PATCH /items/{item_id}/status` set to `resolved` still works as a manual fallback and is unchanged.

### 19.2 Lockout

Five incorrect PINs lock verification of that claim for 30 seconds. The fifth wrong attempt returns 429 with `Retry-After: 30`. While locked, every attempt gets 429 and the PIN is not evaluated, so a correct PIN is also refused. After the lockout ends the counter restarts at five attempts. The counter and lock are stored on the PIN row, so they hold across requests, processes and restarts. Concurrent attempts on one claim are serialized by row locks (item, claim, PIN). Malformed PINs fail with 422 and are not counted.

### 19.3 Endpoints

**`GET /claims/{claim_id}/pickup-pin`** (claimant or administrator; others get 403). Response `PickupPinStatus`:

```json
{ "claim_id": "uuid", "state": "not_issued|active|locked|expired|redeemed|unavailable",
  "issued_at": null, "expires_at": null, "locked_until": null, "redeemed_at": null,
  "attempts_remaining": 5, "max_attempts": 5 }
```

`unavailable` means the claim is not approved or the item is not `claimed`. `attempts_remaining` is set only in state `active`; `locked_until` only in state `locked`.

**`POST /claims/{claim_id}/pickup-pin`** (claimant only, no body). 201 with `PickupPinStatus` plus `"pin": "582901"` and `"replaced_previous": false`. A client that loses this response cannot recover the PIN: the PIN it saw earlier may already be replaced, so it should fetch the status (`issued_at` tells whether a newer PIN exists) and generate a new PIN. 403 for any other user, 409 if the claim is not approved and awaiting pickup or was already handed over. Responses carry `Cache-Control: no-store`.

**`POST /claims/{claim_id}/pickup-pin/verify`** (administrator only). Body `{ "pin": "582901" }`. Spaces and hyphens are accepted ("582-901"). 200:

```json
{ "claim": { "...ClaimAdminResponse, claim_status": "closed" }, "item_status": "resolved", "verified_at": "2027-01-10T09:30:00Z" }
```

### 19.4 Errors

All use the section 9.1 envelope; `details.reason` distinguishes cases.

| Status | `details.reason` | Meaning |
|---|---|---|
| 400 | `invalid_pin` (`attempts_remaining`) | Wrong PIN |
| 401 / 403 | none | Not signed in / not an administrator (verify) or not the claimant (issue) |
| 403 | `own_claim` | An administrator tried to verify a PIN for their own claim (section 19.7) |
| 404 | none | Claim not found |
| 409 | `pin_not_issued` | The student has not generated a PIN |
| 409 | `already_redeemed` (`redeemed_at`) | PIN already used, item already handed over |
| 409 | `claim_not_eligible` | Claim not approved or item not `claimed` |
| 410 | `expired` | PIN older than the TTL |
| 422 | none | PIN is not 6 digits |
| 429 | `locked` (`retry_after_seconds`, `locked_until`) | Lockout; `Retry-After` header set. The ordinary rate limit also returns 429 without `reason` |

### 19.5 Configuration, retention and operations

| Setting | Default | Meaning |
|---|---|---|
| `PICKUP_PIN_SECRET` | dev value | Keys the PIN hash. Deployed environments need 32+ random characters, different from `QR_SIGNING_SECRET` |
| `PICKUP_PIN_SECRET_ID` | `1` | Id stored inside each new hash |
| `PICKUP_PIN_PREVIOUS_SECRETS` | empty | `id=secret,id=secret`: older keys that still verify existing PINs |
| `PICKUP_PIN_TTL_HOURS` | 72 | PIN lifetime |
| `PICKUP_PIN_ATTEMPT_RETENTION_DAYS` | 90 | Age after which non-success attempt rows are purged |

Rotation (see `security-design.md` section 12.6): add a new id and secret, move the old pair into `PICKUP_PIN_PREVIOUS_SECRETS`, and drop it only after `PICKUP_PIN_TTL_HOURS`. Outstanding PINs keep working through a rotation done this way; if an old key is removed too early, those PINs are refused (logged as a configuration error) and students generate new ones.

Retention: `python -m app.maintenance purge-pin-attempts [--execute]` removes attempt rows that are not `success` and older than the retention period. Success rows stay (one per claim at most). Without `--execute` it only counts. Compose profile `ops` has the service `retention-pin-attempts`; schedule it externally, for example daily.

### 19.6 Database (migrations 0004 and 0005, additive)

- `pickup_pins`: `id`, `claim_id` (FK claims, cascade), `item_id` (FK items), `pin_hash`, `issued_at`, `expires_at`, `failed_attempts`, `locked_until`, `superseded_at`, `redeemed_at`, `redeemed_by_user_id`. Partial unique indexes allow one open and one redeemed PIN per claim.
- Migration 0005 adds the unique index `uq_claims_id_item` on `claims (id, item_id)` and the composite foreign key `fk_pickup_pins_claim_item` from `pickup_pins (claim_id, item_id)`, so a PIN can only reference its own claim's item, plus `ix_pickup_pin_attempts_created` for retention.
- `pickup_pin_attempts`: append-only log of every verification attempt (`claim_id`, `pickup_pin_id`, `admin_user_id`, `outcome`, `created_at`). The submitted PIN is never stored or logged. Outcomes: `success`, `invalid_pin`, `locked`, `expired`, `already_redeemed`, `not_issued`, `not_eligible`.

Existing claims are unaffected. An already-approved claim simply has no PIN until its claimant generates one.

### 19.7 Separation of duties for administrators

An account that is both an administrator and the claimant of a claim (a student with an open claim who was promoted) may read that claim but not act as staff on it. These calls return 403 with `error.details.reason = "own_claim"` and the message "You cannot act as staff on your own claim. Another administrator must handle it.":

- `PATCH /claims/{claim_id}/review`, for the administrator's own claim, and for an approval that would auto-reject the administrator's own competing claim
- `POST /claims/{claim_id}/pickup-pin/verify`, for the administrator's own claim (refused before the PIN is checked, so no attempt is counted)
- `PATCH /items/{item_id}/status`, when a claim it would approve, close, reject or revoke is the administrator's own
- `POST /claims/{claim_id}/messages`, when an administrator posts on their own claim

Promoting a user who has open claims is allowed and does not change those claims; the `admin_promoted` audit record carries `open_claims`. No other behavior of these endpoints changed. See `security-design.md` section 7.3a.


---

## 20. QR Handover (DEV-106 / DEV-108)

### 20.1 Lifecycle

1. An administrator approves a claim. The item becomes `claimed`.
2. The administrator calls `POST /claims/{claim_id}/handover/send` (the claim page, the claim conversation and the Handover tab all have the button). The backend checks the claim is `approved` and the item `claimed`, that the administrator is not the claimant and holds no claim on the item (section 19.7), then under the item lock revokes any open code, creates a new one valid for `HANDOVER_TOKEN_TTL_HOURS` (72) from that moment, and adds a message with `kind = "handover_qr"` and fixed text to the claim's thread. The claimant gets an e-mail without the code.
3. The claimant opens the claim page or the conversation. `GET /claims/{claim_id}/handover` returns `qr_token`, which the browser draws as a QR image. Administrators get the state only.
4. At the desk the student shows the QR and their student ID. The administrator scans it (handheld USB/Bluetooth scanner, or the phone or laptop camera) or pastes it. `POST /handover/scan` verifies the signature, looks the claim up and returns the item and the claimant (name, e-mail, student ID). It changes nothing.
5. The administrator compares the physical ID with the details shown, ticks the confirmation and calls `POST /claims/{claim_id}/handover/confirm` with `id_verified: true`. Without it the call fails with 422 and nothing changes.
6. In one transaction (item row, claim row, token row locked in that order) the token is redeemed with a conditional `UPDATE ... WHERE redeemed_at IS NULL AND revoked_at IS NULL AND expires_at > now`, the claim becomes `closed`, the item `resolved`, and a status-history row is written. The claimant is e-mailed that the handover was recorded.

### 20.2 Token

`CLF2.<handle>.<expires_unix>.<signature>`. The handle is 128 random bits stored in `handover_tokens`. The signature is HMAC-SHA256 over handle and expiry with `QR_SIGNING_SECRET` under its own domain prefix. The code holds no name, e-mail, student ID, claim ID or item ID. A forged or altered code fails the signature check (constant-time compare) before any database lookup and is answered with the same 400 as an unknown code. The code is rebuilt from the stored row each time the claimant opens it; it is never stored as such, and never written to a message, notification, inbox preview, e-mail or log line.

A code is refused when it is malformed or forged (400 `invalid`), already used (409 `already_redeemed`), replaced or cancelled (409 `revoked`), past its expiry (410 `expired`), or when the claim is no longer approved and waiting for pickup (409 `claim_not_eligible`). Sending a new code revokes the previous one. Releasing the item, or any manual handover, revokes the open code.

### 20.3 Manual fallback

When the QR cannot be scanned (broken phone, no camera), an administrator uses `PATCH /items/{item_id}/status` with `resolved`, `id_verified: true` and a `note` with the reason. The reason and "student ID verified" go into the staff-only status history with the administrator and timestamp, and the audit line carries `via=manual`. The call uses the same item and claim locks as the QR path. The two paths end in the same state, so whichever commits first makes the other fail its status check: a handover can happen once.

### 20.4 Audit events

One `app.audit` line each, with IDs and outcomes only: `handover_qr_issued`, `handover_qr_revoked` (with `reason`), `handover_qr_send_refused`, `handover_scanned`, `handover_scan_refused` and `handover_confirm_refused` (with `outcome`), `handover_qr_expired`, and `handover_confirmed` (with `via=qr|manual`, `id_verified=True`, the actor and `at`). Refusals for conflict of interest are recorded by `own_claim_refused` and `conflicted_item_refused` as for other staff actions.

### 20.5 Database (migration 0007, additive)

- `handover_tokens`: `id`, `claim_id` (FK claims, cascade), `handle` (unique), `issued_by_user_id`, `issued_at`, `expires_at`, `revoked_at`, `revoked_by_user_id`, `redeemed_at`, `redeemed_by_user_id`, `id_verified_at`. Partial unique indexes allow one open and one redeemed token per claim.
- `claim_messages.kind` (`text` default, or `handover_qr`, with a check constraint) and `claim_messages.handover_token_id` (nullable FK, set null).
- Nothing is dropped or rewritten, and the PIN tables are untouched. The previous release keeps working against the new schema because `kind` has a server default.

### 20.6 Configuration

`HANDOVER_TOKEN_TTL_HOURS` (default 72), `QR_SIGNING_SECRET` (already required, at least 32 characters in staging and production), `PICKUP_PIN_ENABLED` (default `true` during the transition).

---

## 21. Lost Items Reporting Workflow

### 21.1 Architecture and Separation

The Lost Items workflow (`/api/v1/lost-items`) is separate from Found Items (`items`), Claims (`claims`), and legacy `item_reports` (`report_type = 'missing'`). A lost-item report never creates a found item or a claim, and legacy `missing` reports in `item_reports` remain accessible through `/api/v1/reports` and `/api/v1/users/me/reports` without mixing into `/api/v1/lost-items`.

### 21.2 Status Lifecycle and Privacy

- **Statuses:** `open`, `potential_match`, `recovered`, `closed` (`recovered` and `closed` are final; all edits, photo changes, status changes, and messages are refused once final).
- **Visibility & Privacy:**
  - Other students see `open` and `potential_match` reports only, with contact details/digits masked in `title`, `description`, and `last_known_location`, no `identifying_details`, no `reporter` identity, and `photo = null` for sensitive categories (ID/wallet/document).
  - The reporting student (owner) sees full unmasked fields and `identifying_details` for all of their own reports.
  - Administrators see full unmasked fields, `identifying_details`, `reporter` summary, `matched_item`, and `status_note`.
- **Separation of Duties:** An administrator cannot change status or post messages on their own lost-item report (`403`, `error.details.reason = "own_lost_item"`).
- **Photo Storage:** Optional single photo stored privately under `lost-items/{report_id}/{uuid}.{ext}` and returned via short-lived signed URLs (`LostItemPhoto`). Replacing or deleting a photo removes the previous storage object after DB commit. Account deletion closes active lost reports, clears `identifying_details`, soft-deletes the rows, and deletes their storage objects.

### 21.3 Endpoints

| Endpoint | Method | Access | Purpose |
| --- | --- | --- | --- |
| `/api/v1/lost-items` | POST | Student | Submit lost-item report (`multipart/form-data`, optional `photo`, capped by `MAX_ACTIVE_LOST_ITEMS_PER_USER`) |
| `/api/v1/lost-items` | GET | Student, Administrator | Browse/search lost reports (`keyword`, `category`, `date_from`, `date_to`, `status`; `reporter_id` admin-only) |
| `/api/v1/lost-items/mine` | GET | Student | List the authenticated student's own lost reports |
| `/api/v1/lost-items/{report_id}` | GET | Student, Administrator | Retrieve lost report detail (`404` for closed/recovered/deleted when viewed by non-owner student) |
| `/api/v1/lost-items/{report_id}` | PATCH | Owner (Student) | Update report fields while `status = 'open'` |
| `/api/v1/lost-items/{report_id}/close` | PATCH | Owner (Student) | Close own non-final report (`status = 'closed'`) |
| `/api/v1/lost-items/{report_id}/photo` | POST | Owner (Student) | Upload or replace photo while `status = 'open'` |
| `/api/v1/lost-items/{report_id}/photo` | DELETE | Owner (Student) | Remove photo while `status = 'open'` |
| `/api/v1/lost-items/{report_id}/status` | PATCH | Administrator | Transition status (`open` ↔ `potential_match`, `recovered`, `closed`); `potential_match` requires an active `matched_item_id`, `recovered` requires `note` |
| `/api/v1/lost-items/{report_id}/messages` | GET | Owner, Administrator | List private messages on the lost-item report |
| `/api/v1/lost-items/{report_id}/messages` | POST | Owner, Administrator | Post a private message while non-final (admin messages notify the owner by email; isolated from claim notifications) |
