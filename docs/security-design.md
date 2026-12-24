# Security Design Documentation

## 1. Introduction

This document defines the proposed security design for the Item Finder / Campus Lost-and-Found Retrieval System. It is the security specification for an undergraduate capstone project. Section 20 records which controls are implemented and tested, which depend on configuration, and which are known limitations. Nothing here has been verified against live Clerk, Supabase Storage or Resend.

The security design is based on the authoritative project documentation for the system architecture, database design, API design, and module design. It remains consistent with the established technology stack and workflows:

- Frontend: ReactJS, React Router DOM, TanStack Query
- Backend: Python, FastAPI, Pydantic, SQLAlchemy ORM
- Database and storage: PostgreSQL on Neon, Supabase Storage for item photographs
- External services: Clerk for authentication, Resend for email notifications

This document identifies the primary security objectives, sensitive assets, threats, required controls, and testing strategy for the system. It also distinguishes between mandatory requirements and optional recommendations that require project approval before implementation.

> (assumed) The system is designed as a single backend service with external identity and email providers. This document does not assume a broader security infrastructure beyond the existing project architecture.

---

## 2. Security Objectives

The security design supports the following objectives in the context of a campus lost-and-found application:

### 2.1 Confidentiality
Confidentiality ensures that only authorized users can access private information such as claim records, private messages, user profiles, and photo metadata. In this system, confidentiality is essential for claim discussions, administrative review, and access to item records that may reveal location, ownership, or contact context.

### 2.2 Integrity
Integrity ensures that records are not modified in unauthorized or unintended ways. The system must protect item status, claim status, report decisions, and photo metadata from tampering. The backend must validate all state transitions and prevent unauthorized changes to claim, report, and item records.

### 2.3 Availability
Availability ensures that the service remains usable during routine and abnormal conditions. Threats include spam submissions, excessive API requests, repeated claim attempts, oversized uploads, and dependency outages. Controls are needed to preserve service stability for students and administrators, though the project does not define production-level SLAs.

### 2.4 Authentication
Authentication ensures that a user is who they claim to be. In this project, authentication is handled by Clerk. The frontend receives a valid session token, and the backend validates that token before resolving the local application user profile.

### 2.5 Authorization
Authorization ensures that an authenticated user is allowed to access, edit, or review only the resources permitted by role and business rules. Authorization is not the same as authentication. A valid session does not grant access to all resources.

### 2.6 Accountability
Accountability ensures that actions such as report decisions, claim approvals, and item status updates can be traced to a specific actor or review context. This is supported by the claim status history and related audit-oriented records already described in the database design.

### 2.7 Privacy
Privacy protects sensitive information such as claim activity, private communications, and item images from exposure beyond the authorized workflow. Privacy is especially important because the system handles student records and claim-related interactions in a campus environment.

### 2.8 Data Protection
Data protection covers user-related data, item records, claim content, and stored photo metadata. This includes secure storage, proper handling of storage metadata, minimizing unnecessary disclosure in email notifications, and protecting secrets such as credentials and API keys.

---

## 3. System Assets and Data Classification

The following assets are relevant to the system. The classification reflects the sensitivity and protection requirements expected for a campus item recovery platform.

| Asset | Description | Sensitivity | Security Requirement |
|---|---|---|---|
| User identity and profile information | Local application user records, role assignment, and identity mapping | High | Protect from unauthorized access and enforce role-based authorization |
| Clerk identity references and authentication tokens | Clerk-issued identifiers and session tokens used for backend validation | High | Validate signatures and claims on every request; do not trust client-supplied identity values |
| Item records | Canonical item metadata such as title, category, status, description, and location | Medium | Restrict modification to authorized roles and validate status transitions |
| Found and missing reports | User-submitted reports for item discovery or loss | Medium | Protect report content, enforce review rules, and prevent false or malicious reports |
| Claim records | Student claims against items and related review outcomes | High | Enforce ownership checks, role restrictions, and audit history |
| Private claim messages | Claim-specific communication between students and administrators | High | Restrict to authorized claim participants and require claim-level authorization |
| Claim status history | Timeline of claim state transitions | High | Maintain immutability or controlled write access for audit integrity |
| Item photographs | Image file metadata and storage object references | Medium to High | Validate file content, restrict access, and protect storage object metadata |
| QR references | QR payloads or encoded references for claim or item workflows | Medium | Do not expose sensitive data and validate server-side if used for redemption |
| Administrative operations | Moderation, approval, item status updates, and claim review actions | High | Require explicit admin authorization and log relevant events |
| Database credentials | Credentials used to connect to PostgreSQL | High | Keep in environment variables or secure secret storage; never expose to frontend |
| Supabase Storage credentials | Credentials used to access object storage | High | Keep server-side only; do not expose to frontend or public clients |
| Resend API credentials | Email service credentials | High | Keep server-side only; restrict blast radius and protect secret handling |
| Application configuration and secrets | Internal settings, environment values, and tokens | High | Store securely; avoid logging; protect against accidental disclosure |

> (assumed) The project does not currently define a formal data retention or classification policy beyond the information in the architecture and database design documents.

---

## 4. Threat Modeling

The threat assessment below uses the STRIDE model to identify realistic threats against this system. The design treats these as security requirements, not as claims that the system already implements them.

| Threat | Affected Component | Attack Scenario | Potential Impact | Proposed Mitigation |
|---|---|---|---|---|
| Spoofing | Authentication and User Management | An attacker impersonates another user by submitting a valid-looking client token or manipulated identity field | Unauthorized account access and false claim/report submission | Require Clerk token validation on the backend; use the verified session identity, never client-supplied identity values; enforce backend role and resource checks |
| Tampering | Item records, claim records, report records, item status transitions | A user modifies item or claim identifiers in requests to access or alter another record | Unauthorized modification of item or claim state | Enforce authorization on every resource access; validate status transitions; use server-side business rules and database integrity constraints |
| Repudiation | Administrative actions and claim decisions | A user or administrator denies approving or rejecting a claim or report | Weak accountability and disputed decisions | Maintain auditable claim status history, capture actor and timestamp references, and protect logs from tampering |
| Information Disclosure | Private claim messages, item metadata, user profiles | A student accesses another student’s claim or private messages through manipulated IDs | Exposure of sensitive information | Enforce claim-participation and ownership checks; avoid returning unrelated records; provide minimal data in responses |
| Denial of Service | APIs, search endpoints, photo upload endpoints | An attacker bombards search, claim submission, or upload endpoints with invalid or excessive requests | Service degradation and resource exhaustion | Rate limiting, request-size validation, pagination caps, graceful error handling, and dependency timeouts |
| Elevation of Privilege | Admin-only routes, claim review, item management | A student attempts to access administrator-only endpoints or status update routes | Unauthorized moderation and system control | Enforce role-based authorization on each protected endpoint; verify admin role against local profile and check resource context |

### 4.1 Relevant Attack Scenarios

The following scenarios are directly relevant to the system requirements described in the architecture and API design documents:

- An attacker impersonates another user.
- A student accesses another student’s claim.
- A student accesses private messages outside their claim.
- A user changes an item, report, claim, or message identifier to access another resource.
- An unauthorized user modifies item status.
- An attacker submits false found-item or missing-item reports.
- A malicious or oversized photo upload is accepted.
- Supabase Storage or Resend credentials are exposed.
- Unauthorized administrative operations are attempted.
- Search or submission endpoints are abused for spam.
- QR references are manipulated or accessed without authorization.
- Email notifications leak private information or are sent for unverified events.

> (assumed) The threat model does not assume full production security monitoring, but it establishes the minimum required defensive controls for a capstone-level system design.

---

## 5. Authentication Security

The authentication flow follows the design already documented in the architecture and API specification:

```mermaid
flowchart LR
    U[User] --> Clerk[Clerk Authentication]
    Clerk --> FE[React Frontend]
    FE --> AUTH[Authorization: Bearer Token]
    AUTH --> API[FastAPI Backend]
    API --> Verify[Verify token signature and claims]
    Verify --> Profile[Resolve local user profile]
    Profile --> RBAC[Role + resource authorization]
    RBAC --> App[Protected business operation]
```

1. Clerk authenticates the user.
2. The frontend obtains a valid session token.
3. The frontend sends the token through the Authorization Bearer header.
4. FastAPI verifies the token signature and relevant claims.
5. The backend identifies the authenticated user.
6. The backend retrieves the corresponding local user profile.
7. The backend applies role and resource authorization.

### 5.1 Token Verification
The backend must validate the Clerk token before accepting any authenticated request. Verification should include checking the expected issuer, signing algorithm, audience or token audience claims, expiration claims, and user identity claims. The token must be validated on the server side; the frontend must not be trusted to establish identity.

### 5.2 Token Expiration and Invalid Tokens
The system must reject expired, malformed, or otherwise invalid tokens. Requests that lack an Authorization header or include a malformed Authorization value must fail with the appropriate error response and should not create application-side trust state.

### 5.3 Secure Token Handling
The project must treat tokens as sensitive security material. They must:

- be transmitted only over HTTPS
- be stored in a secure client-side mechanism as required by the frontend implementation
- not be logged by the application or browser console code
- not be exposed in URLs, query strings, or error messages
- not be trusted if they are not validated by the backend

### 5.4 Authentication Versus Authorization
Authentication answers the question: “Who is this user?” Authorization answers: “What is this user allowed to do?” The system must maintain this distinction. A user who is authenticated may still be denied access to another user’s claim, another user’s private message, or admin-only endpoints.

### 5.5 Why the Frontend Must Not Establish Identity
The frontend is not a trusted security boundary. A client can manipulate browser state, request payloads, and resource identifiers. Therefore, the backend must treat all request parameters as untrusted and verify resource ownership and roles from the authenticated server context.

### 5.6 Local User Profile Mapping
After Clerk token verification, the backend retrieves or creates the corresponding local application user profile. This local record stores role and application-specific state such as activity status. The local user profile must be used to evaluate permissions rather than trusting client-provided role values.

---

## 6. Authorization and Access Control

The system defines the following primary roles:

- Students
- Administrators

These roles are established in the architecture and API design documents and must be enforced on the backend.

### 6.1 Role-Based Access Control (RBAC) and Administrator Provisioning
The following role model is required:

- Students may submit reports, view own reports, search active items, submit claims on active items, view own claims, and participate in authorized claim threads.
- Administrators review reports, create and moderate canonical items, review all claims, manage item status, and perform moderation operations.
- A user may only access protected resources if both authentication and resource-level authorization succeed.

**Administrator Provisioning Control:**
To prevent unauthorized privilege escalation, administrator accounts are provisioned exclusively through an administrator invitation (created on the Administrators page, or for the first administrator with `python -m app.cli create-admin --email <email>`), or direct database administration in PostgreSQL. The backend must reject and ignore any user-supplied role parameters in registration/profile payloads, and must never trust user-editable Clerk public metadata for administrative authorization.

### 6.2 Resource-Level Authorization
Role checks alone are insufficient. Resource-level authorization must validate whether the authenticated user is allowed to access the specific object instance:

- a student can view only their own reports and claims (`user_id == current_user.id`)
- `GET /api/v1/items/{item_id}/claims` is strictly restricted to administrators; students cannot query claims submitted by other users
- a private claim message thread is visible only to the verified claimant student and authorized administrators
- status history responses must redact internal staff review notes when requested by students

### 6.3 Permission Matrix

| Resource / Operation | Student | Administrator |
|---|---|---|
| Retrieve own profile (`/users/me`) | Yes | Yes |
| Retrieve another user profile | No | Yes, if permitted by admin workflow |
| Submit found/missing report (`POST /reports`) | Yes | Yes |
| Cancel own pending report (`PATCH /reports/{id}/cancel`) | Yes (own report only) | No |
| View item listings (`GET /items`, `/items/search`) | Yes (active items only) | Yes (all items) |
| Search items | Yes (active items only) | Yes (all items) |
| Manually record found item (`POST /items`) | No | Yes |
| Create claim (`POST /claims`) | Yes (active items only) | No |
| Withdraw own claim (`PATCH /claims/{id}/withdraw`) | Yes (own claim only) | No |
| View own claims (`GET /users/me/claims`) | Yes | Yes |
| View item claims queue (`GET /items/{id}/claims`) | **No (Forbidden / IDOR Protection)** | **Yes** |
| Approve or reject report (`PATCH /reports/{id}/review`) | No | Yes |
| Approve or reject claim (`PATCH /claims/{id}/review`) | No | Yes |
| Update item status (`PATCH /items/{id}/status`) | No | Yes |
| Access private claim conversation (`/claims/{id}/messages`) | Yes (claimant only) | Yes (authorized staff) |
| Send private claim message (`/claims/{id}/messages`) | Yes (claimant only) | Yes (authorized staff) |
| View claim status history (`/claims/{id}/status-history`) | Yes (redacted, no staff notes) | Yes (full audit notes) |
| Upload item photo (`POST /items/{id}/photos`) | No | Yes |
| Upload report photo (`POST /reports/{id}/photos`) | Yes (own report only) | Yes |
| Send pickup QR through the claim messages | No | Yes (not on their own claim) |
| View own pickup QR | Yes (own claim; receives the code) | Status only, never the code |
| Scan a pickup QR / confirm a QR handover | No | Yes (not on their own claim; ID check required) |
| Informational QR reference card (legacy) | Yes (own claim only) | Yes |

### 6.4 Security Requirements for Specific Features

#### User Profile Access
- Authenticated users may access and update their own permitted profile fields.
- Access to other user profile data is restricted to administrators.

#### Item Browsing and Search Visibility
- Students can browse and search only approved, eligible items where `item_status = 'active'`.
- Items with status `claimed`, `resolved`, or `archived` are excluded from student search results to protect privacy.
- Missing-item reports in `item_reports` are never exposed in public search results.
- Item status updates require administrator authorization and valid lifecycle transitions.

#### Found and Missing Reports
- Report creation requires student or administrator authentication.
- Report review, approval, and rejection are restricted to administrators.
- Approving a found report creates a canonical item and transfers photo associations within an atomic database transaction.
- Missing reports remain inquiry records and never generate claimable items.

#### Claim Submission, Review, and Competing Claims
- Claim creation requires an authenticated student session and an active canonical item.
- Competing claims: Multiple pending claims may coexist on an active item.
- Approving a claim is restricted to administrators and executed under a pessimistic database lock (`SELECT ... FOR UPDATE`): approving one claim transitions the item to `claimed` and auto-rejects all competing pending claims.
- `GET /api/v1/items/{item_id}/claims` is strictly restricted to role `Administrator`. Students are forbidden from viewing claims submitted by others.

#### Protection of Internal Staff Review Notes
- Internal staff review notes (`claims.review_note`, `claim_status_history.note`) contain administrative evaluation rationale and dispute records.
- API endpoints returning claim details or status history enforce field-level redaction: internal staff notes are omitted in student responses and visible only to administrators.

#### Private Claim Communication
- Only the verified claimant student and authorized administrators may access a claim message thread.
- Direct object references must be validated against `claim.claimant_user_id == current_user.id` or administrator role.

#### Item Photographs and Private Storage Access
- Uploaded files are validated for size (<= 5 MB), allowed MIME types (`image/jpeg`, `image/png`, `image/webp`), and binary magic bytes.
- The storage bucket remains strictly private; no public bucket read access is permitted.
- Image viewing is served via short-lived Supabase Storage signed URLs generated by the backend for authorized callers.
- Photos attach to `item_reports` (`report_id`) upon initial submission and transfer association to `items` (`item_id`) upon approval without re-uploading storage objects.

#### QR Handover and Pickup PIN
- The pickup QR is sent by an administrator for a claim that is `approved` (item `claimed`) and is shown only to the claimant (section 12).
- QR payloads are random, signed and expiring, with no personal data and no database keys.
- Possession of a QR code alone does not establish ownership. Scanning is read-only; the item is released only after the administrator confirms that they checked the student's physical ID.
- If the QR cannot be scanned, the administrator confirms the handover manually with the same attestation and a recorded reason.
- The claimant-generated pickup PIN (section 12.6) is legacy: it remains available only while `PICKUP_PIN_ENABLED=true`.

### 6.5 BOLA / IDOR Prevention

Broken Object Level Authorization (BOLA / IDOR) occurs when an application validates user authentication but fails to verify that the caller is authorized to access the specific requested resource instance.

In this system, primary BOLA/IDOR risk vectors include:
1. **Item Claims Queue (`GET /api/v1/items/{item_id}/claims`):**
   - *Attack Scenario:* A student caller supplies an `item_id` to retrieve all claims and view competing claimants' identities and ownership proofs.
   - *Enforced Control:* Endpoint strictly restricted to role `Administrator`. Student callers receive HTTP 403 Forbidden.
2. **Claim Retrieval (`GET /api/v1/claims/{claim_id}`):**
   - *Attack Scenario:* A student caller changes `claim_id` to inspect another student's claim details.
   - *Enforced Control:* FastAPI dependency validates `claim.claimant_user_id == current_user.id` for student callers.
3. **Private Claim Communication (`/api/v1/claims/{claim_id}/messages`):**
   - *Attack Scenario:* A student attempts to read or post messages in a claim thread belonging to another student.
   - *Enforced Control:* Explicit validation that caller is the claim owner or an administrator.
4. **Report Moderation (`PATCH /api/v1/reports/{report_id}/review`):**
   - *Enforced Control:* Route-level administrator role check before any database access.

Every protected resource access must validate that the authenticated user is authorized to access the specific object instance, even when the endpoint itself is otherwise accessible.

This must be enforced through:

- role checks
- ownership checks
- claim-participation checks
- resource-specific authorization functions
- no trusted reliance on guessable or sequential object identifiers

> (assumed) Unpredictable identifiers may reduce enumeration risk, but they are not a substitute for authorization checks.

---

## 7. API Security

The FastAPI REST API must enforce security at the application layer because frontend hiding of routes or UI elements is not an effective control.

### 7.1 Authentication Dependencies
The backend must require authentication for all endpoints that operate on protected resources. Authentication should be centralized through a dependency that:

- verifies the request token
- resolves the authenticated user
- retrieves the local profile
- fails with a structured error response when the user is not authenticated

### 7.2 Role-Based Authorization Dependencies
Protected endpoints must use backend-enforced role dependencies, such as requiring the user to be an administrator for moderation or claim review operations. Role checks must be applied on the server, not inferred from the frontend interface.

### 7.3 Resource Ownership Checks
The backend must verify ownership or valid participation before allowing access to:

- a student’s own reports
- a student’s own claims
- private claim message threads
- item photo metadata associated with a particular item
- any object where the user is not allowed to view or modify the full resource

### 7.3a Administrator Scope and Separation of Duties
Every active administrator may read and act on every claim: the application has no department or custody scoping (it is a documented Phase 2 option, not built). The one object-level rule for administrators is **separation of duties**. An account that is both administrator and claimant (a student with an open claim who is later promoted) can read its own claim but cannot act as staff on it. `services/authz.py::forbid_own_claim` refuses with 403 (`details.reason = "own_claim"`) and writes an `own_claim_refused` audit line, before any lock is taken or any change is made, in these places:

| Operation | Refused when |
|---|---|
| `PATCH /claims/{id}/review` | the claim is the actor's, or approving it would auto-reject a competing claim that is the actor's |
| `POST /claims/{id}/pickup-pin/verify` | the claim is the actor's (refused before the PIN is hashed, so no attempt is recorded) |
| `POST /claims/{id}/handover/send`, `POST /handover/scan`, `POST /claims/{id}/handover/confirm` | the claim is the actor's, or the actor holds a pending or approved claim on the item (refused before any lock, change or attempt) |
| `PATCH /items/{id}/status` | any claim the change would approve, close, reject or revoke is the actor's |
| `POST /claims/{id}/messages` | the actor is an administrator and the claim is theirs |

Reading the claim, its history, messages, QR status and PIN status stays allowed. Promotion of a user with open claims is allowed: it is not blocked and claims are not withdrawn, but the audit record carries `open_claims=<n>` (pending plus approved). Another administrator handles the claim as usual. Known gaps: an administrator can still reject (not approve) a competitor's claim on an item where they hold a pending claim themselves, and a promoted claimant cannot withdraw their own claim (withdrawal is student-only), so another administrator has to reject it.

### 7.4 Pydantic Validation
The API must validate all request data with Pydantic. Validation should cover:

- required fields
- correct types
- accepted enums or allowed string values
- size or length constraints
- invalid nested structures
- invalid workflow transitions

### 7.5 Mass-Assignment Prevention
The API must avoid accepting arbitrary client-supplied fields that could overwrite protected or sensitive fields. This includes rejecting unexpected or unauthorized fields, especially in patch/update operations and nested request bodies.

### 7.6 Safe Error Responses
The API should use the error conventions already described in the API design documentation. Error responses must not expose sensitive stack traces, internal implementation details, or raw database error states to the client. The system should differentiate:

- 400 Bad Request for malformed requests
- 401 Unauthorized for missing or invalid authentication
- 403 Forbidden for denied authorization
- 404 Not Found for missing or unauthorized resources
- 409 Conflict for conflicting state or duplicate actions
- 422 Unprocessable Entity for invalid or semantically wrong payloads
- 500/503 for backend or dependency issues

### 7.7 Appropriate HTTP Methods
The API should use standard REST semantics only:

- GET for retrieval
- POST for creation
- PATCH for partial updates or state transition
- DELETE only for clearly authorized removal operations

Unsupported methods or inappropriate action mapping must be blocked.

### 7.8 CORS Restrictions
The frontend is a browser-based React application, but the backend must still enforce strict CORS rules so that cross-origin access is limited to approved origins. This reduces abuse from unintended browser origins.

### 7.9 HTTPS
All production requests should be served over HTTPS only. Sensitive tokens, claim messages, and personal data must not be exposed over plaintext HTTP.

### 7.10 Rate Limiting and Abuse Protection
Where applicable, the API should apply rate limiting and request throttling for endpoints subject to abuse, including item search, report submission, claim creation, and file uploads. This is an important defense against spam, scraping, and brute force or automated abuse. However, specific numeric thresholds must be treated as proposed values requiring testing and approval.

### 7.11 Pagination Limits
List endpoints should enforce maximum page sizes and appropriate pagination to avoid resource exhaustion and excessive payloads. This is especially relevant to item search and claim browsing.

### 7.12 Protection Against Unauthorized State Transitions
The API must reject invalid transitions such as:

- admin review of a report that was already resolved
- claim approval when the claim is not in an eligible state
- item status changes that contradict a claim or report decision
- modification of item metadata by a non-admin user

### 7.13 Why Frontend Route Hiding is Not Sufficient
A frontend UI that hides an admin button or removes a link does not block an attacker from sending the corresponding API request directly. Authorization must be enforced on the backend for every protected action. The frontend may present a user experience but is never the security control.

---

## 8. Database Security

The database design is PostgreSQL on Neon with SQLAlchemy ORM in the FastAPI backend. Database security requirements are essential because the system stores user, claim, report, status, and photo metadata information.

### 8.1 Secure Database Connection Configuration
The backend must configure database access using environment variables and secure secret management. Credentials must not be embedded in source code or exposed to the frontend. The connection string should use secure settings consistent with a hosted PostgreSQL environment and should avoid unnecessary broad network exposure.

### 8.2 Least-Privilege Access
The database access model should follow least privilege. The application should not use a single account with unrestricted administrative rights if a narrower operational role is sufficient. This is a design principle for implementation planning and should be reviewed in deployment.

### 8.3 SQL Injection Prevention
SQLAlchemy ORM helps reduce the risk of SQL injection when queries are constructed using parameterized ORM operations rather than raw string interpolation. However, ORM usage does not eliminate the need for safe query construction and authorization-aware filtering. Backend logic must still validate user inputs and avoid unsafe query patterns.

### 8.4 Foreign-Key Integrity
The database design should enforce relational integrity through foreign keys among:

- users and item_reports
- users and items where required
- items and claims
- claims and claim_messages
- claims and claim_status_history
- items and item_photos

This protects against orphaned records and invalid references.

### 8.5 Transaction Management
Transaction boundaries must be enforced for operations where multiple records must remain consistent, such as:

- claim approval with item status update
- report approval with item creation or update
- photo metadata persistence after storage upload

If one part of the workflow fails, the system must avoid leaving the database in a partial or inconsistent state.

### 8.6 Protection of Private Messages and User Records
Private claim messages and user-related records must be protected from direct exposure outside intended workflows. The data access layer must enforce authorization before returning claim messages or a user profile.

### 8.7 Backup and Recovery Considerations
The project should include backup and recovery planning for PostgreSQL, even though this is not yet implemented. A hosted PostgreSQL service may provide operational backup features, but the project should still define the expected recovery responsibilities and retention assumptions in deployment planning.

### 8.8 Database Error Handling
The database layer should not expose internal database errors to clients. Instead, application-level exceptions should be mapped to safe API responses. This reduces information leakage and prevents attackers from learning implementation details or system structure.

> (assumed) The database design is relational and not yet final. These controls describe required security practices for the implementation environment rather than a completed production deployment design.

---

## 9. File Upload and Supabase Storage Security

The architecture requires backend-mediated item photo uploads. The security workflow must be as follows:

1. Authenticate the user.
2. Verify permission to upload a photograph.
3. Validate file size.
4. Validate allowed file types.
5. Inspect actual file content instead of trusting the filename or Content-Type header alone.
6. Generate safe object keys.
7. Upload the validated file to the private Supabase Storage bucket.
8. Store the object reference and metadata in PostgreSQL.
9. Return an appropriate response.

### 9.1 File Validation Requirements
The backend must validate:

- upload size limits: max 5 MB per file
- allowed image extensions and types: `image/jpeg`, `image/png`, `image/webp`
- actual file content via binary magic bytes inspection (e.g. `\xFF\xD8\xFF` for JPEG, `\x89PNG` for PNG, `RIFF...WEBP` for WebP)
- sanitized server-generated storage object keys (e.g. `reports/{report_id}/{uuid}.jpg`), rejecting client-supplied paths to prevent directory traversal
- verification that declared MIME types match verified magic bytes

The filename and Content-Type header must never be considered authoritative proof that the file is safe. The system inspects actual binary content before upload.

### 9.2 Oversized and Malicious Uploads
Uploads are rejected with HTTP 413 or 415 if they exceed 5 MB, contain malicious executable payloads disguised as images, or fail binary magic byte inspection.

### 9.3 MIME Type Spoofing and Safe Key Generation
Attackers may upload files with misleading names (e.g., `image.php.jpg`) or fake Content-Type headers. The backend strictly ignores client filename values when generating storage keys, assigning secure random UUID-based keys.

### 9.4 Unauthorized Photo Access and Private Presigned Delivery
Supabase Storage objects remain strictly private. Direct public access to the bucket is prohibited, and the bucket has no storage policies, so only the backend (service role key) can read or write it. The backend enforces resource authorization before generating short-lived Supabase Storage signed URLs (15-minute expiration) for authorized callers:
- Students can access signed photo URLs only for active catalog items or their own submitted reports.
- Administrators can access signed URLs for all photos.

### 9.5 Photo Association Transfer Security
Photos uploaded during report submission attach initially to `item_reports` (`report_id`). When an administrator approves a found report:
- Photo metadata updates atomically to `item_id = item.id, report_id = NULL` within the database transaction.
- The binary object in storage remains unchanged, completely avoiding re-upload risks or duplicate media bloat.

### 9.6 Supabase Service Role Key Protection
The Supabase service role key (`SUPABASE_SERVICE_ROLE_KEY`) bypasses Row Level Security and has full access to every bucket in the project, so it is the most sensitive storage credential. It stays strictly server-side: it lives only in the backend's environment or secret store, is sent only from the backend to Supabase over HTTPS, and is never exposed to the frontend, stored in client bundles, logged, or embedded in source code. Controls:
- the frontend build refuses any `VITE_*` variable whose name contains `SERVICE_ROLE` or whose value is an `sb_secret_` key, and the bundle scan fails on the variable name, on `sb_secret_`, and on any JWT whose `role` claim is `service_role`;
- the backend refuses to start in staging or production unless the key is a secret key (`sb_secret_...`) or a legacy JWT with `role = service_role`: a publishable or anon key is rejected, and the error never prints the key;
- browsers only ever receive a signed URL (15 minutes by default), never a key;
- the bucket is private with no public access and no policies on `storage.objects`; `python -m app.maintenance check-storage` verifies this end to end (bucket not public, signed URL works, unsigned and public URLs are refused, deleted object is gone);
- use a dedicated Supabase project for this system, so the key grants access to nothing else, and rotate the key from the Supabase dashboard if it may have leaked (set the new value and restart the API; existing signed URLs stop working at their expiry).

### 9.6a Storage provider
Photos are stored in Supabase Storage (replacing AWS S3, chosen to avoid per-request cloud costs for students). The backend uses the Supabase Storage REST API over `httpx`: upload (`x-upsert: false`, never overwrites), delete, and signed URLs (single and batch). Supabase encrypts storage at rest, so the application sets no encryption or ACL headers. The database column that holds the object key is still called `s3_object_key` (and appears under that name in the API for administrators); renaming it would need a migration for no functional gain.

### 9.7 Safe Object Deletion and Orphan Cleanup
When an item or report is deleted or a photo is removed, the backend ensures both PostgreSQL metadata and storage binary objects are deleted together. If a database failure occurs after an storage upload, the backend catches the error and issues an immediate compensation delete to storage to prevent orphaned files.

---

## 10. Private Messaging Security

The private claim communication model must protect claim conversation privacy and ensure that message access is tightly scoped to the relevant claim context.

### 10.1 Authorization Rules for Message Access
The following rules are required:

- Only authorized claim participants may access a conversation.
- Message retrieval must verify access to the associated claim.
- Message submission must verify sender authorization.
- Students must not access unrelated claim messages.
- Administrators may access conversations only when their documented permissions allow.
- Message content must not be exposed in unrelated API responses or email notifications.

### 10.2 Claim-Level Enforcement
The backend must not trust a client-provided claim id or user id alone. It must verify that the claim exists, is currently valid for the workflow, and that the authenticated user is permitted to access it.

### 10.3 Message Integrity
The system should preserve message integrity by ensuring that each message is associated with a valid claim and sender identity. Message creation should not permit cross-thread posting or unauthorized impersonation.

### 10.4 Audit Considerations
Private message access and submission must be auditable at the application level where the project supports such records. The existing database design already includes claim status history for claim workflows; any additional security logging should be treated as an optional application-level recommendation and marked clearly as such.

---

## 11. Email Notification Security

The system uses Resend for email notifications, but the email layer is not a security boundary or proof of ownership.

### 11.1 Server-Side Credential Control
Resend API credentials must remain server-side only. They must not be exposed in the React frontend or client-side code. Credentials should be managed through secure environment variables or equivalent deployment secret storage.

### 11.2 Minimal Disclosure
Email content must not unnecessarily disclose personal information or sensitive claim details. Notification bodies should include only the minimum necessary information required for the student or administrator to identify the event.

### 11.3 Event Integrity
Notifications must be tied to legitimate application events such as report review, claim status changes, or item-related workflows. The backend must not send email based on unvalidated or unauthenticated user actions.

### 11.4 User-Provided Content Safety
Any user-provided text used in email notifications must be sanitized and constrained to avoid unsafe message content or unintended leakage. The application should avoid embedding raw message content in ways that could create injection or content-poisoning issues.

### 11.5 Delivery and State Consistency
Email delivery failures must not silently corrupt the application state. If the email request fails, the backend should record the fact and maintain the actual business outcome separately from the email transport outcome.

### 11.6 Distinction Between Event and Delivery
The application event may be recorded successfully even when the email service returns an error or delay. An email being successfully sent is not proof of claim approval, item ownership, or item resolution. The application must treat the business workflow as the authoritative source of truth, with the email as a communication mechanism.

---

## 12. QR Code Security

The system hands items over against a signed QR code that staff send to the claimant and later scan. The design is conservative, and the earlier deferral of QR redemption is reversed.

### 12.1 Sensitive Data Avoidance
The QR payload is `CLF2.<handle>.<expires>.<signature>`: a random handle, an expiry and an HMAC. It never contains a name, e-mail, student ID, claim ID, item ID or any other database key. What a code belongs to is found only after the signature checks out, by an authenticated administrator, on the server.

### 12.2 Non-Predictable Signed References
The handle is 128 random bits (`secrets.token_urlsafe(16)`). The signature is HMAC-SHA256 over handle and expiry with `QR_SIGNING_SECRET` under a separate domain prefix, compared in constant time. A forged, truncated, extended or otherwise altered code fails before any database lookup, and is answered exactly like an unknown code (400 `invalid`) so nothing can be probed.

### 12.3 QR Possession Is Not Ownership
Possession of a QR code alone does not establish ownership. Scanning is read-only. The item is released only by a separate confirmation, which the server accepts only with `id_verified = true`: the administrator attests that the student's physical ID matches the claimant shown. The server cannot see the ID, so the attestation, the administrator and the time are recorded (status history and audit).

### 12.4 Lifecycle Controls
- A code is valid for 72 hours from the moment it is sent (`HANDOVER_TOKEN_TTL_HOURS`).
- Sending a new code revokes the previous one. Releasing the item or completing a manual handover revokes the open code. A claim has at most one usable code (partial unique index).
- Expired, revoked, redeemed, forged and tampered codes are refused with distinct, audited outcomes. A code for one claim cannot confirm another claim.
- Redemption is a conditional `UPDATE ... WHERE redeemed_at IS NULL AND revoked_at IS NULL AND expires_at > now` backed by a unique index, inside one transaction that also closes the claim and resolves the item. Locks are taken item, claim, token, the same order as every other claim operation.

### 12.5 Delivery and Access Control
- Only an administrator can send a code, only for an approved claim, and not on their own claim or an item on which they hold a claim (section 7.3a).
- The code reaches the claimant only from `GET /claims/{id}/handover` (authenticated, `Cache-Control: no-store`). Administrators receive the state, never the code.
- The thread message that announces the code has fixed text and a `kind` of `handover_qr`. The code is never stored in or derived into message content, notification payloads, inbox previews, e-mails or log lines; the e-mail says only that a code is ready.
- Scan and confirm are administrator-only and rate limited per user.

### 12.5a Camera scanning
The camera reader decodes in the browser with WebAssembly. The decoder file is served from this application, not from a public CDN. A Content-Security-Policy that enforces `script-src` needs `'wasm-unsafe-eval'`; the policy in `frontend/scripts/csp.mjs` includes it. Camera access needs HTTPS; handheld scanners and pasting need nothing.

### 12.5b Audit
`handover_qr_issued`, `handover_qr_revoked`, `handover_qr_send_refused`, `handover_scanned`, `handover_scan_refused`, `handover_qr_expired`, `handover_confirm_refused` and `handover_confirmed` (with `via`, `id_verified`, actor and time) are written as IDs and outcomes only. The code, its handle and the reason text never appear in an audit line.

### 12.5c Manual Handover Fallback
`PATCH /items/{id}/status` to `resolved` needs `id_verified: true` and a reason. It runs under the same item and claim locks and ends in the same state as the QR path, so a claim can be handed over once, by one path. The reason is kept in the staff-only status history.

### 12.6 Pickup PIN Handover Verification (legacy, `PICKUP_PIN_ENABLED`)

This section describes the PIN workflow kept during the transition. With `PICKUP_PIN_ENABLED=false` its endpoints answer 404.

- **Generation:** a 6-digit PIN from `secrets.randbelow`, created only when the claimant asks, for a claim that is `approved` with the item `claimed`. It is returned once and is never retrievable through any endpoint. Administrators never see it.
- **Storage:** only a salted scrypt digest, further keyed with HMAC-SHA256 under `PICKUP_PIN_SECRET`, in `pickup_pins.pin_hash`. The stored value records the key id that made it. The PIN is never written to logs, the attempt table, error bodies or any cache (`Cache-Control: no-store` applies to the whole API).
- **Secret handling:** `PICKUP_PIN_SECRET` is separate from `QR_SIGNING_SECRET`. Generate it with `python -c "import secrets; print(secrets.token_urlsafe(48))"`, keep it in the secret store or environment, never in the repository or the frontend bundle (`check-bundle` scans for the name). Deployed environments refuse to start with the default, a value under 32 characters, or the QR secret.
- **Rotation:** set a new `PICKUP_PIN_SECRET` and a new `PICKUP_PIN_SECRET_ID`, and move the old pair into `PICKUP_PIN_PREVIOUS_SECRETS` (`id=secret`, comma separated). New PINs use the new key, outstanding PINs keep verifying with the old one, so a routine rotation invalidates nothing. Remove an old pair only after `PICKUP_PIN_TTL_HOURS` (72 by default) have passed since the rotation, because every PIN expires by then. Removing it earlier makes the affected PINs fail verification: the failure is logged as a configuration error (`key id ... is not configured`), the PIN is refused, and the student generates a new one. Hashes written before key ids existed are verified with `QR_SIGNING_SECRET`, so do not rotate the QR secret before those PINs have expired.
- **Brute-force control:** five wrong PINs lock that claim for 30 seconds, stored on the PIN row, so the lock holds across requests, workers and restarts. While locked, even the correct PIN is refused. The failed-attempt count and a running lockout carry over when the claimant replaces the PIN, so regenerating never grants extra attempts. The per-user rate limit applies on top.
- **Single use and concurrency:** the item, claim and PIN rows are locked in that order. Redemption is a conditional update backed by unique indexes (one open and one redeemed PIN per claim). The slow hash runs before the locks are taken and is used only if the PIN row is unchanged once the locks are held. Claim closure, item resolution, PIN redemption, the status-history row and the attempt row commit in one transaction. The response and the e-mail are built before the commit, so a failure there rolls everything back instead of reporting an error for a handover that happened.
- **Authorization:** only the claimant may generate a PIN. Only an administrator may verify, for the claim named in the URL, so a PIN cannot release a different claim. Any active administrator may verify any claim, because the application has no per-administrator or department scoping.
- **Audit:** every attempt is stored in `pickup_pin_attempts` (claim, PIN row, administrator, outcome, time) and written to the `app.audit` log as IDs and outcomes only. Retention: `python -m app.maintenance purge-pin-attempts --execute` (Compose service `retention-pin-attempts`, profile `ops`) deletes rows that are not `success` and are older than `PICKUP_PIN_ATTEMPT_RETENTION_DAYS` (default 90). `success` rows are kept, at most one per claim. Schedule it externally like `purge-photos`.
- **E-mail:** the handover notice is best-effort. It is sent by a background task only after the transaction has committed, bounded retries, no durable queue. A provider outage loses the notice but never changes or fails the handover. This is the same limitation as every other notification (section 20).

---

## 13. Logging and Auditing

The system must keep records of security-relevant events without creating unnecessary personal data exposure. This section distinguishes between required audit-related records already described in the database design and proposed application security logging that may require additional design decisions.

### 13.1 Security Events to Record
At minimum, the system should record or preserve information about:

- authentication failures where available
- authorization failures
- administrative report decisions
- claim approval and rejection
- item status changes
- important claim workflow transitions
- relevant security-related errors

This recordkeeping should align with the database design’s claim status history concept and other audit-oriented fields.

### 13.2 Safe Logging Practices
The following rules are required:

- Never log authentication tokens.
- Never log passwords, secret credentials, or API secrets.
- Avoid unnecessary personal information in logs.
- Protect log access through appropriate access controls.
- Use timestamps and actor/resource references where supported.

### 13.3 Distinguishing Audit Tables from Application Security Logs
The existing database design includes claim_status_history and other operational fields that support accountability. If an additional application security log is introduced, it must be clearly marked as a proposed design addition rather than an existing system entity.

> (assumed) Additional audit tables or security event stores may be helpful for implementation but are not part of the current documented database design.

---

## 14. Availability and Abuse Prevention

Availability security protects the project from service disruption and abuse.

### 14.1 Potential Availability Threats
The system may face:

- excessive API requests
- repeated claim submissions
- automated report flooding
- oversized photo uploads
- abusive search endpoints
- external service outages
- database connection exhaustion

### 14.2 Required Controls
At a minimum, the project should add or consider:

- rate limiting or request throttling for high-volume endpoints
- request-size validation for all payloads and file uploads
- pagination limits for listing and search endpoints
- graceful handling of dependency failures
- timeout and retry controls when interacting with external services
- backend validation before expensive operations are processed

### 14.3 Optional Recommendations
The following controls are useful but should be treated as optional recommendations requiring approval and validation:

- dedicated WAF or reverse proxy protections
- fine-grained rate limit policies per route or role
- centralized abuse detection and alerting
- service-level health checks and enhanced resilience strategies

These are not required by the current architecture and should not be treated as mandatory project features unless approved.

---

## 15. Security Risk Assessment

This risk register uses a qualitative scale:

- Likelihood: Low, Medium, High
- Impact: Low, Medium, High
- Risk Level: Low, Medium, High, Critical

Criteria:

- Low: limited effect, small attack surface, easy to mitigate
- Medium: important user or administrative impact, moderate likelihood
- High: significant exposure or direct unauthorized access to sensitive data or functions
- Critical: likely unauthorized access to sensitive records, administrative functions, or widespread service disruption

| Risk ID | Threat | Likelihood | Impact | Risk Level | Mitigation |
|---|---|---|---|---|---|
| SEC-001 | Unauthorized access to another user’s claim or private messages | Medium | High | High | Enforce claim-level authorization, ownership checks, and BOLA/IDOR validation on all protected resources |
| SEC-002 | Unauthorized item or claim status modification | Medium | High | High | Validate admin role, verify state transitions, and enforce transaction-safe updates |
| SEC-003 | Malicious or oversized photo upload | Medium | Medium | Medium | Validate file size, file type, and content, and reject unsafe media before upload |
| SEC-004 | Spoofing via manipulated client identity | Medium | High | High | Require backend verification of Clerk tokens and never trust frontend-supplied identity values |
| SEC-005 | False or abusive report submission | High | Medium | High | Validate payloads, enforce rate limiting, and maintain administrator review workflow |
| SEC-006 | QR code misuse (forgery, replay, sharing, expiry) | Medium | Medium | Medium | Signed random token without personal data, 72-hour expiry, revocation on re-send, single redemption, ID-check attestation, server-side validation (section 12) |
| SEC-007 | Email notification leakage | Low to Medium | Medium | Medium | Keep content minimal, server-side, and tied to legitimate application events |
| SEC-008 | External credential exposure | Low | High | High | Keep the Supabase service role key, Resend, and database secrets server-side only; avoid frontend exposure |
| SEC-009 | Search or API spam abuse | Medium | Medium | Medium | Apply request throttling, pagination limits, and graceful validation |
| SEC-010 | Insecure access to admin functions | Low to Medium | High | High | Require admin role checks on every admin endpoint and validate the target resource |

### 15.1 Prioritization
The highest-priority risks are:

1. Unauthorized access to claims, messages, or other protected resources
2. Manipulation of item or claim state via API tampering
3. Spoofing or invalid identity assumptions
4. Unauthorized administrative operations
5. Exposure of external service credentials

These risks directly affect confidentiality, integrity, and user trust and therefore require the most attention during implementation.

---

## 16. Security Testing Strategy

Security testing must be aligned with the documented requirements and should be performed in a developer-controlled or explicitly authorized test environment. It must not be conducted against third-party systems without authorization.

### 16.1 Authentication Testing
- Missing token
- Invalid token
- Expired token
- Malformed Authorization header
- Token with valid structure but invalid signature or claims

### 16.2 Authorization Testing
- Student accessing administrator-only endpoints
- Student accessing another student’s resource
- Unauthorized claim access
- Unauthorized message access
- Unauthorized item status modification

### 16.3 BOLA / IDOR Testing
- Replace resource IDs in API requests to test cross-user access boundaries
- Attempt student access to `GET /api/v1/items/{item_id}/claims` (must return HTTP 403 Forbidden)
- Attempt cross-user claim access (`GET /api/v1/claims/{id}` where claimant != current user; must return HTTP 403 or 404)
- Attempt unauthorized access to another student's report or private claim message thread
- Confirm that object ownership is checked after route-level authentication succeeds
- Verify that student requests to `/api/v1/claims/{id}/status-history` return public schemas with internal staff notes redacted

### 16.4 Input Validation Testing
- Missing required fields
- Invalid data types
- Excessively long input
- Unexpected fields (mass-assignment attempts)
- Invalid workflow transitions
- Duplicate or conflicting submissions

### 16.5 File Upload Testing
- Files exceeding 5 MB limit
- Disallowed file extensions (.exe, .php, .sh, .html)
- MIME type spoofing (e.g. executable with .jpg extension)
- Magic byte verification failures
- Directory traversal attempts in filenames
- Unauthorized photo uploads

### 16.6 Business Logic and Concurrency Testing
- Duplicate active claim submission by the same student against the same item (must return HTTP 409 Conflict)
- Simultaneous competing claim submissions by different students (must succeed and remain pending)
- Concurrent claim approval attempts on the same item by two administrators (the first must succeed and set item to `claimed`; the second must be rejected with HTTP 409 Conflict)
- Verification that approving one claim auto-rejects all competing pending claims on that item with audit entries in `claim_status_history`
- Verification that missing-item reports do not generate claimable items in `items`
- Verification that students can only search items where `item_status = 'active'`
- Sending a QR for an unapproved claim, and scanning or confirming forged, tampered, expired, revoked or redeemed codes (all refused, none changes state)

### 16.7 Security Testing Execution Notes
All testing should verify the real application behavior through the actual backend and API layer. It should not rely on mock-only assertions or backend-only semantics without checking the real response behavior and enforcement logic.

---

## 17. Security Requirements Traceability

| Requirement ID | Security Requirement | Affected Module | Related API/Entity | Priority |
|---|---|---|---|---|
| SEC-001 | Verify Clerk tokens on the backend before accepting authenticated requests | Authentication and User Management | /api/v1/auth/me; users | High |
| SEC-002 | Enforce role-based authorization for student and administrator access | Authentication and User Management | users, /api/v1/users, /api/v1/reports, /api/v1/claims | High |
| SEC-003 | Enforce resource ownership checks for claim, report, and message access | Claim Submission and Verification, Private Claim Communication | claims, claim_messages, item_reports | High |
| SEC-004 | Require valid transitions for item, report, and claim status changes | Item Management, Claim Submission and Verification, Administrative Management | items, item_reports, claims, claim_status_history | High |
| SEC-005 | Validate incoming request payloads and reject malformed objects | All modules | All API endpoints | High |
| SEC-006 | Prevent BOLA / IDOR access via object ID tampering (including /items/{id}/claims admin restriction) | All protected modules | items, reports, claims, claim_messages, item_photos | High |
| SEC-007 | Validate file size (<= 5MB), MIME type, and binary magic bytes before storage upload | Item Photo Management | /api/v1/reports/{id}/photos, /api/v1/items/{id}/photos | High |
| SEC-008 | Protect storage object references via private buckets and short-lived signed URLs | Item Photo Management | item_photos | High |
| SEC-009 | Ensure private claim communication remains inaccessible outside authorized claim context | Private Claim Communication | claim_messages, /api/v1/claims/{claim_id}/messages | High |
| SEC-010 | Protect admin-only moderation endpoints and prevent privilege escalation via backend bootstrap | Administrative Management, Auth & User Mgmt | /api/v1/reports/{id}/review, /api/v1/claims/{id}/review, /api/v1/items | High |
| SEC-011 | Keep Resend credentials and notification flow server-side only; omit staff notes | Email Notification | Resend integration | High |
| SEC-012 | Keep personal data and the raw token out of QR payloads, messages, previews and e-mail; read-only scan, confirmed release | QR Handover | /api/v1/claims/{claim_id}/handover, /api/v1/handover/scan | Medium |
| SEC-013 | Redact internal administrative review notes in student-facing claim status history responses | Claim Submission and Verification | /api/v1/claims/{id}/status-history | High |
| SEC-014 | Enforce student catalog search visibility strictly to active items | Search and Filtering | /api/v1/items, /api/v1/items/search | High |
| SEC-015 | Enforce atomic concurrency locking during claim approval to prevent competing claim race conditions | Claim Submission and Verification | claims, items, claim_status_history | High |

---

## 18. Established Security Decisions and Scope Boundaries

The following security architecture decisions are formally established:

- **BOLA / IDOR Enforcement on Claims:** Established. `GET /api/v1/items/{item_id}/claims` is strictly restricted to administrators. Student callers receive HTTP 403 Forbidden.
- **Internal Staff Notes Redaction:** Established. Response models apply field-level authorization: internal staff review notes are omitted from student responses and visible only to administrators.
- **Administrator Provisioning:** Established. Administrator roles are provisioned exclusively through an administrator invitation (created on the Administrators page, or for the first administrator with `python -m app.cli create-admin --email <email>`) or database administration, never from client claims or public Clerk metadata.
- **Private Media Delivery:** Established. The Supabase Storage bucket are private. Photos are rendered via short-lived Supabase Storage signed URLs generated by the backend.
- **Dual-Parent Photo Transfer:** Established. Photos ingest with `report_id` and transfer to `item_id` upon approval without re-upload.
- **Competing Claim Concurrency:** Established. Approving one claim uses pessimistic locking (`SELECT ... FOR UPDATE`), transitions the item to `claimed`, and automatically marks competing claims as `rejected` with an audit note.
- **Search Visibility Rules:** Established. Student search queries are forced to filter `item_status = 'active'`.
- **QR Handover:** Scope Decision, reversing the earlier deferral. Handover is verified by staff scanning a signed QR, reviewing the claim and confirming the student's physical ID (section 12); the 6-digit PIN is legacy and manual confirmation is the fallback.
- **Operational Policies Deferred to Deployment:** Automated data retention schedules and long-term audit log archival are operational policies to be configured during production deployment.

---

## 19. Conclusion

The Item Finder / Campus Lost-and-Found Retrieval System is a campus-oriented application that handles sensitive information, user identity, claim decisions, report review, private messaging, item photographs, and administrative moderation. The security design therefore requires strict backend enforcement of authentication, authorization, resource ownership, validation, and status-control logic.

The core principle of this security design is that identity and authorization are enforced by the FastAPI backend using validated Clerk session metadata and resource-aware permission checks. The system must prevent object-level authorization failures, ensure that all state transitions are valid and auditable, protect item photo uploads and storage metadata, and minimize disclosure in email and QR workflows.

This document establishes the security requirements for the system. Section 20 states how far the implementation meets them.

---

## 20. Implementation Status, Privacy Shield and Known Limitations

### 20.1 Privacy shield (PM spec DEV-104)

All student-facing item text goes through `backend/app/services/privacy.py`:

- Sensitive items (`items.is_sensitive`, ID/wallet/document categories): no photos for students; numbers of 6 or more digits in title, description and location become `[hidden]`.
- All items: e-mail addresses and phone-number-like digit groups are masked for students.
- The same functions serve catalog rows, item detail, the item inside claim responses, QR pickup cards and e-mail bodies, so there is one rule to maintain.
- Search cannot be used to probe masked text: `keyword`, `location` and `sort=title` ignore the free text of sensitive items for students, and the excluded rows are also left out of `total` and pagination.
- Administrators see stored text and all photos.

Tests: `backend/tests/test_privacy.py`, `test_hardening.py`, `frontend/e2e/student.spec.js`.

### 20.2 Audit trail (section 13.1)

Claims: append-only `claim_status_history`. Report decisions, claim decisions, item creation, item edits and item status changes: one `app.audit` log line each (`backend/app/core/audit.py`) with actor ID, resource ID and decision or status values only. No notes, no item text. Retention of these lines belongs to the log collector; there is no audit table for items or reports in the MVP schema. Test: `backend/tests/test_audit.py`.

### 20.3 Upload handling (section 9)

Beyond size, magic-byte and declared-type checks: images are fully decoded and re-encoded (`storage._reencode`), which rejects truncated or polyglot files, removes metadata including GPS position, and caps decoded size at `MAX_IMAGE_PIXELS`. Request bodies are counted while streaming (`BodyLimitMiddleware`), so chunked uploads without `Content-Length` are stopped at `MAX_UPLOAD_BYTES` plus 512 KB. Tests: `backend/tests/test_uploads.py`, `test_photos.py`.

### 20.4 Concurrency

Item row locks have a bounded wait (`LOCK_TIMEOUT_SECONDS`); a timed-out request returns 409 with a "refresh" message. One lock order everywhere: account, then item, then claim, report or PIN/QR row.

- **Per-person limits and duplicates.** Creating a claim, report or lost report first locks the person's account row (`common.lock_account`), so parallel requests of one person are counted one after another.
- **Closing an account** takes the same lock. Nothing can be submitted for an account that is being deleted or deactivated, and an approval that lands during the deletion stops the deletion.
- **Recovery.** Marking a lost report recovered locks the matched found item; the unique index `uq_lost_item_recovered_match` backs it up.
- **Uploads** go to storage before any row is locked and without holding a database connection. If the later check refuses the photo, the file is deleted again.

Tests: `backend/tests/test_concurrency.py` (real PostgreSQL). Lock timeout test: `backend/tests/test_postgres.py::test_lock_timeout_gives_409_asking_the_admin_to_refresh` (needs PostgreSQL).

### 20.5 Content-Security-Policy

Every production build enforces a CSP through a `<meta>` tag generated by `frontend/scripts/csp.mjs`; the Clerk host is read from the publishable key. nginx and `vercel.json` add a header with `frame-ancestors 'none'`, which a `<meta>` tag cannot set, and `Strict-Transport-Security`.

### 20.5a Administrator accounts

- **Where the role comes from:** only `users.role`. At first sign-in it is `administrator` when the verified Clerk email has a pending invitation, created by an administrator (`/admin/administrators`) or by `python -m app.cli create-admin` for the first administrator. Clerk metadata and request fields are never read.
- **No student ID for administrators.** Students without a valid ID get 403 at provisioning (`auth._provision`).
- **Administrator sign-in lock.** Five rejected sign-ins in one browser disable the `/admin/login` form for 5 minutes (`useSignInLock.js`, kept in localStorage). This is a deterrent only: passwords go from the browser to Clerk, so a script, another browser or `/login` skips it. The enforced control is Clerk's account lockout (Dashboard > Protect > Sign-in security), which applies to the account.
- **Student IDs are self-declared.** They come from the username chosen at sign-up and there is no student list to check. `student_id_verified_at` is set when staff compare the physical card (Users tab, or a QR/manual handover with the ID check). Correcting or freeing a number clears it and updates the Clerk username in the same operation. Audit: `student_id_verified`, `student_id_unverified`, `student_id_changed`, `student_id_freed`.
- **Invitation use:** an invitation is marked used only in the transaction that creates the administrator row or changes an existing student's role; if that transaction fails the invitation stays pending. The foreign key `admin_invitations.accepted_user_id` is enforced on PostgreSQL, so provisioning is regression-tested there (`test_postgres.py::test_invited_address_is_provisioned_as_administrator_on_postgresql`).
- **Last administrator:** deactivate and demote lock the active administrator rows before counting (`FOR UPDATE`) and return 409 if none would remain; tested for concurrent requests on PostgreSQL (`test_postgres.py`). The same shared helpers (`administrators.lock_active_administrators` and `refuse_if_last_active`) guard `PATCH /users/{id}/status` when it targets an administrator; before that, the route had no guard and two administrators could deactivate each other at once. Tested 10 rounds on PostgreSQL through the users route alone and mixed with the administrators route.
- **Audit:** `admin_promoted` (with `open_claims`), `admin_demoted`, `admin_deactivated`, `admin_reactivated`, `admin_invited`, `admin_invite_revoked`, `user_deactivated`, `user_reactivated` (student accounts, and `via=users_status`) and `own_claim_refused` lines on `app.audit`, with IDs only. Deactivation through `PATCH /users/{id}/status` is an `app.audit` record like the others; it was a plain log line before.
- **Residual risks:** an invitation to a wrong address grants admin to whoever owns it until it is revoked or expires (14 days), so the pending list is shown in the Administrators page. The frontend's hidden logo gesture to `/admin/login` is a convenience only.

### 20.5b Rate limits

`core/rate_limit.py`. Every refusal is 429 with `Retry-After`. The address comes from `core/client_address.py` (20.8). While `TRUSTED_CLIENT_IP_HEADER` is unset, an address the visitor can write is not trusted: on Render all visitors share one identity. If the setting is enabled, the configured header is trusted as it arrives; origin verification, a check that the request really came through Cloudflare, is not implemented yet. An IPv6 visitor is counted by /64 network.

| Counted by | Setting (default per minute) | Covers |
|---|---|---|
| Address | `RATE_LIMIT_IP_PER_MINUTE` (3000) | Every API request. A flood ceiling, high because a campus shares a few addresses. Always in memory |
| Address, rejected tokens only | `RATE_LIMIT_AUTH_FAILURES_PER_MINUTE` (60) | Requests with a missing or invalid token. Valid tokens from the same address are not affected |
| Verified Clerk ID | `RATE_LIMIT_USER_PER_MINUTE` (240) | Everything one account does |
| Verified Clerk ID | `RATE_LIMIT_PROVISION_PER_MINUTE` (10) | First sign-ins, which call the Clerk API |
| Account and action | `RATE_LIMIT_SEARCH_PER_MINUTE` (60) | Item and lost-item search, own reports and claims, report queue, users, conversations |
| Account and action | `RATE_LIMIT_WRITE_PER_MINUTE` (20) | Claims, reports, messages, profile, PIN and QR; one counter per kind |
| Account and action | `RATE_LIMIT_UPLOAD_PER_MINUTE` (10) | Photo uploads |
| Account and action | `RATE_LIMIT_ADMIN_PER_MINUTE` (60) | Reviews, item changes, account and administrator changes |

`tests/test_abuse_and_input.py` fails when a write endpoint has no limit of its own.

### 20.6 Known limitations (not fixed, by design for the MVP)

| Limitation | Effect | Required before |
|---|---|---|
| Rate-limit counters are in process memory by default (`core/rate_limit.py`) | With N workers or replicas the effective limits are N times higher; counters reset on restart | Running more than one API process: set `RATE_LIMIT_BACKEND=database` |
| E-mails are sent as in-process background tasks (`services/email.py`) | A restart or crash loses queued mail; failures are retried 3 times and logged | Relying on e-mail for anything time-critical |
| No audit table for report and item decisions | Audit lines exist only in logs | A requirement to query the audit trail from the application |
| Animated images keep one frame | Uploaded GIF-like WebP/APNG become still images | Never, unless animation is wanted |

The shared limiter uses the existing PostgreSQL (`rate_limit_counters`), so no extra service is needed. Implementation plan for the e-mail queue: an `email_outbox` table (recipient, subject, text, attempts, `next_attempt_at`) written in the same transaction as the business change and drained by a worker. `docker-compose.prod.yml` pins one worker and `app.preflight` warns when `WEB_CONCURRENCY` is above 1.

### 20.7 Open findings from the OWASP review (2026-12-24)

Not fixed: each needs a decision, a configuration change or a data change that was outside the review.

| ID | Severity | Finding | Needed to close it |
|---|---|---|---|
| R1 | Medium | **Confirmed in production, not resolved.** Production accepts a forged `X-Forwarded-For` address as the visitor's address, so the limits counted by address can be bypassed. A fix is in the code and is not deployed. See 20.8 | Deployment, then the verification in 20.8 |
| R2 | Low | Photos of cancelled and rejected reports stay in storage. `purge-photos` covers catalog items only, and a student cannot delete photos of a cancelled report | A retention period, then an extension of `purge-photos` |
| R3 | Informational | Pillow 13.0.0 has CVE-2026-137940 (`ImageMath`), with no fixed release at the time. The application does not use `ImageMath` | Upgrade when a fixed release exists |
| R4 | Low | Categories are free text in the API. One that is not in `_SENSITIVE_CATEGORIES` (for example "passport") gets no privacy shield, so its photo can be public | A decision on the category list |
| R5 | Informational | JPEG photos stored before the comment-stripping fix may still contain a comment | An approved clean-up of stored photos |

### 20.8 Client address and proxy trust (R1)

**Status (2026-12-24): confirmed in production, not resolved.** The fix is implemented and tested locally. It is not deployed, and no Render setting has been changed.

**Evidence of the problem.** Two `GET /api/v1/health` requests with a forged header; the application logged the forged address:

| `X-Request-ID` | `X-Forwarded-For` sent | `client=` logged |
|---|---|---|
| `r1-probe-1` | `203.0.113.1` | `203.0.113.1` |
| `r1-probe-2` | `203.0.113.2` | `203.0.113.2` |

A visitor who changes the header gets a new allowance for anonymous search, for rejected tokens and for the address ceiling (20.5b). Limits counted by account are not affected.

**Request path and who controls what.**

| Hop | What it does to the visitor's address | Basis |
|---|---|---|
| Visitor | Can write any `X-Forwarded-For` | Probes above |
| Cloudflare | Sees the real connection. Writes it to `CF-Connecting-IP`, and appends it to `X-Forwarded-For` behind whatever the visitor wrote | [Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/) |
| Cloudflare | Refuses a request that already has `CF-Connecting-IP`: 403, error 1000. `X-Forwarded-For`, `True-Client-IP` and `CF_Connecting_IP` are let through | Tested against production on 2026-12-24 |
| Render proxy | Passes the request on. Its addresses, and whether it keeps `CF-Connecting-IP`, are not documented; [one developer reports](https://rohitpaulk.com/articles/render-rails-remote-ip) that it does | **Not verified here** |
| uvicorn | With `FORWARDED_ALLOW_IPS=*`, takes the first `X-Forwarded-For` entry. [Render sets that value](https://render.com/docs/environment-variables) for native Python services | Inferred for this service: the effective value has not been read |

The trust boundary is therefore Cloudflare: on a request that passes it, `CF-Connecting-IP` is the header a visitor cannot write. No Render or Cloudflare address range is trusted or assumed.

**Access without Cloudflare** (tested against production on 2026-12-24 with `GET /api/v1/health`):

| Attempt | Result |
|---|---|
| The public URL through each address found (`216.24.57.16`, `.18`, and `.1` from Render's DNS guide) | Every answer came through Cloudflare. No address that skips it was found, which does not prove that none exists |
| Forged `CF-Connecting-IP` over HTTP/2, HTTP/1.1, plain HTTP, and sent twice | 403 from Cloudflare |
| `CF-Connecting-IP` empty, or with a space before the colon; `CF_Connecting_IP`; `Connection: CF-Connecting-IP` | Reached the application. What it received is unknown, so stage 2 has a check for these |
| Another service in the same Render workspace, over the private network | Not tested. Cloudflare is not on that path, so the header can be forged there. [Free web services cannot receive private traffic](https://render.com/docs/private-network) |

**The application does not verify that a request came through Cloudflare.** It cannot: uvicorn has replaced the peer address, and Render's own addresses are not published. With `TRUSTED_CLIENT_IP_HEADER` unset this does not matter, because the header is ignored. With it set, a request that arrives another way is believed.

**What the application does** (`backend/app/core/client_address.py`), first match wins:

| Condition | Identity |
|---|---|
| `TRUSTED_CLIENT_IP_HEADER=CF-Connecting-IP` | That header. Missing, repeated or malformed: the shared identity `unverified` |
| `RENDER=true` (set by Render on every service) | Always the shared identity `unverified` |
| Otherwise (local, `docker-compose.prod.yml`) | `request.client`, as before. In the compose file only nginx reaches the API, and it overwrites the header |

- No other header name is accepted; the application refuses to start with one.
- IPv6 addresses are normalized and counted by /64, because one connection can use all of its /64. IPv4 written as IPv6 counts as IPv4.
- The access log shows the same address (in full), so `client=` can be relied on.
- Account limits and all thresholds are unchanged.

**Two stages.**

1. *Deploying the code* stops the forgery without any setting. **Accurate identification of visitors is still blocked at this stage**: everyone shares the limits counted by address, which are 60 anonymous list requests, 60 rejected tokens and 3000 requests in total per minute. In a simulation, 10 signed-out testers opening a list every 20 seconds were never refused, 15 were refused 0.4% of the time and 20 about 10%. Signed-in people have their own search allowance. One person can use up the shared ones, and 3000 requests a minute would also refuse signed-in requests and `/api/v1/health`.
2. *Setting `TRUSTED_CLIENT_IP_HEADER=CF-Connecting-IP`* on Render tells visitors apart. If Render does not pass the header on, everyone stays `unverified`: no worse than stage 1. This stage relies on Cloudflare being the only way in, which the application cannot check. It needs a decision to accept that, or the origin proof below.

**Origin proof (proposed, not implemented).** Serve the API from a host name in a Cloudflare zone of our own, with a Transform Rule that sets a secret header, for example `X-Origin-Proof`. The application would trust `CF-Connecting-IP` only together with that secret, compared in constant time, and use `unverified` otherwise. The `onrender.com` address and private traffic lack the secret, so forging there gains nothing, and no address range is needed. It requires a DNS change, a new API address in the frontend, a secret on Render, and a check of which `CF-Connecting-IP` arrives when a request passes our zone and then Render's.

**Verification in production.**

| Stage | Check | Pass |
|---|---|---|
| 1 | `GET /api/v1/health` with a forged `X-Forwarded-For` and a new `X-Request-ID` | `client=unverified` |
| 2 | The same request from two networks | Each `client=` is that network's own public address |
| 2 | Wait two minutes, then 65 anonymous `GET /api/v1/items` within a minute from one network, each with a different `X-Forwarded-For` | About 60 are 200 and the rest 429 |
| 2 | Immediately afterwards, the same request from the other network | 200 |
| 2 | A request that sends its own `CF-Connecting-IP` | 403 from Cloudflare |
| 2 | Requests with an empty `CF-Connecting-IP`, with `CF-Connecting-IP : 203.0.113.1` (space before the colon) and with `CF_Connecting_IP: 203.0.113.1` | `client=` is the sender's own address or `unverified`, never the forged one |

R1 may be marked resolved only when all of them pass.

**Rollback.** Removing `TRUSTED_CLIENT_IP_HEADER` returns to stage 1, which is still safe. Rolling back the code brings the forgery back.

**Remaining limits.**

- The header is only as good as the path: another service in the same Render workspace can reach the API over the private network and write it. Do not set it where requests can arrive without Cloudflare.
- An address is not a person: a campus behind one NAT address, or one IPv6 /64, shares an allowance.
- Someone who holds a larger IPv6 block has many /64s (65536 in a /48). The service had no IPv6 address on 2026-12-24.
- If `RENDER` were missing on Render, the application would use uvicorn's address again. The stage 1 check shows this.
- `FORWARDED_ALLOW_IPS=none` on Render would also make uvicorn itself ignore forwarded addresses (`none` matches no address). The application no longer depends on it. `*` must not be relied on.

Tests: `backend/tests/test_client_address.py`. They cover uvicorn, the application and the limiter, not Render's proxy.
