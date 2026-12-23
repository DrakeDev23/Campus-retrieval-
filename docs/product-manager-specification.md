# Product Management Specification & Engineering Sprint Plan
## Campus Lost-and-Found Retrieval System (ItemFinder)

**Document Status:** Product roadmap. For what is built, §11 (MVP delivery status) is authoritative.  
**Author:** Lead Product Manager  
**Collaborators:** UI/UX Lead, Lead Software Engineer, QA Engineering Lead, Campus Safety Operations  
**Target Repository:** `campus-retrieval/frontend` & `campus-retrieval/backend`  
**Target Audience:** Engineering Team, Product Team, AI Agents, Operational Stakeholders  

---

## 1. Executive Summary & Product Vision

Every semester, hundreds of valuable personal and academic items—student identification cards, laptops, scientific calculators, dorm key fobs, classroom master keys, and flash drives containing exams—are misplaced across campus grounds, lecture halls, and laboratories. 

The traditional campus recovery process is manual, fragmented, and stressful. Students scramble between building janitorial desks and the central security office, while professors must interrupt tight lecture schedules to physically transport items left in classrooms down to distant administration offices.

**The Vision:**  
*Campus Retrieval* is a centralized, privacy-conscious, and dignity-first web platform that connects students, faculty, and campus security officers. It transforms a frustrating offline search into a transparent, secure, 6-stage digital workflow: from instantaneous reporting and classroom sweep intake to tamper-proof verification and seamless QR retrieval.

---

## 2. Target Personas & Core User Needs

To build a product that genuinely serves our campus community, we design for three distinct user groups:

### 2.1 Persona 1: The Rushed Undergraduate Student ("Alex")
* **Context:** Navigates back-to-back lectures across different campus quadrangles; heavily reliant on mobile devices; carries essential items (school ID required for gate/library access, laptop, notes, dorm keys).
* **Pain Points:**
  * **High Anxiety:** Losing an ID card risks being locked out of dorms or barred from midterm examinations.
  * **Time Constraints:** Cannot spend an hour walking between security posts during a 15-minute class break.
  * **Privacy Fears:** Hesitant to post publicly about lost items because photos often display full student names, ID numbers, or home addresses.
  * **Uncertainty:** No visibility into whether a found item has been turned in or if a submitted claim is being processed.
* **Product Response:**
  * Clean, mobile-first claim tracker with clear visual milestones (Stages 1 through 6).
  * Automated PII masking for student IDs and wallet contents on public catalog cards.
  * Digital retrieval pass: staff send a signed QR code in the claim conversation and the student shows it with their ID at the desk (built; the legacy 6-digit PIN stays during the transition; countdown timer and proxy delegation are still Phase 2).

### 2.2 Persona 2: The Busy Professor / Faculty Member ("Prof. Santos")

> **Not in MVP:** The `faculty` role, department custody routing, and proxy pickup delegation described for this persona are Phase 2 roadmap items. The current MVP architecture (`system-architecture.md`, `database-design.md`, `api-design.md`, `security-design.md`) defines only two roles, `student` and `administrator`, and has no `department` or proxy/delegation fields. See §9 for the full reconciliation note.

* **Context:** Teaches consecutive 50-minute lectures in different auditoriums; manages sensitive academic materials (curriculum notes, exam memory sticks, grading rubrics, master door keys).
* **Pain Points:**
  * **Classroom Sweeps:** Constantly finds laptops, notebooks, glasses, and phones left on student desks after dismissing a 100-person lecture.
  * **Logistical Friction:** Cannot physically hike across campus to Central Security between 10:00 AM and 10:15 AM classes.
  * **High-Stakes Losses:** Misplacing an exam flash drive or master key is an administrative emergency that requires immediate, confidential reporting rather than a generic public bulletin.
  * **Proxy Needs:** Professors often cannot visit the physical security window personally during office hours and need to authorize a trusted Student Assistant (SA) or Department Secretary to retrieve items.
* **Product Response:**
  * **"Classroom Sweep" Quick-Turn-In:** A streamlined bulk intake form allowing faculty to log 1 to 5 items left in a specific lecture hall in under 60 seconds.
  * **Department Custody Handoff:** Options to note that items were surrendered to the Department Secretary Office (e.g., *Engineering Hall Room 302*) rather than Central Security.
  * **Faculty Badge & Priority Routing:** Verified faculty accounts get accelerated routing for academic equipment and confidential inquiry tags for sensitive materials.
  * **Authorized Proxy Pickup Pass:** Enables faculty to delegate pickup to a designated student assistant or departmental staff member with dual-identity verification.

### 2.3 Persona 3: The Campus Security & Custody Officer ("Officer Cruz")
* **Context:** Stationed at the primary campus security desk or lost-and-found repository; handles hundreds of physical custody items and claimant interactions.
* **Pain Points:**
  * **Fraudulent Claims:** Students claiming high-value items (MacBooks, AirPods) without verifying ownership, wasting officer time.
  * **Disorganized Logbooks:** Paper-based or spreadsheet logs lead to misplaced items, redundant storage, and lost chain of custody.
  * **Dispute & Handover Risk:** Unclear proof of who surrendered an item or who picked it up, creating liability for campus administration.
* **Product Response:**
  * Side-by-side claim verification portal matching claimant proof against custody evidence.
  * Single-scan QR pass lookup followed by a separate, ID-verified confirmation, with the administrator and time recorded (built; printable release receipts are Phase 2).
  * Private, in-app audit messaging to request supplemental proof (e.g., serial number, wallpaper description, lock-screen photo) without disclosing personal contact numbers.

---

## 3. Cross-Functional Team Operating Model

As Product Manager, I lead through clear alignment, objective metrics, and close collaboration with our team:

```
                      ┌──────────────────────┐
                      │   Product Manager    │
                      │ (Vision & Roadmap)   │
                      └──────────┬───────────┘
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
┌──────────────────┐   ┌───────────────────┐   ┌───────────────────┐
│  UI/UX Designer  │   │ Engineering Lead  │   │    QA Engineer    │
│ (Journeys & UI)  │   │(Frontend/Backend) │   │ (Test & Security) │
└──────────────────┘   └───────────────────┘   └───────────────────┘
```

### 3.1 Collaborating with the UI/UX Designer
* **Focus:** Low cognitive load under stress, campus visual language, mobile responsiveness, and accessibility (WCAG 2.1 AA).
* **Cadence:** Weekly design reviews and Figma component sign-offs before sprint planning.
* **Deliverables:**
  * Interactive user journey maps for both Student claiming and Faculty classroom drop-offs.
  * Wireframes prioritizing clear typography, high-contrast statuses, and unambiguous action buttons.
  * Design tokens in Tailwind CSS that match university branding while maintaining neutral clarity for security staff.

### 3.2 Collaborating with Developers (Frontend & Backend)
* **Focus:** Strict contract-first development, data integrity, concurrency safety, and clean separation between presentation and business logic.
* **Cadence:** Bi-weekly sprint planning, daily 15-minute standups, and mid-sprint backlog refinement.
* **Deliverables:**
  * OpenAPI 3.0 / FastAPI schemas defined upfront so frontend engineers can develop against mock services in `src/services/` without blocking.
  * Reusable React component architecture utilizing TanStack Query for caching and server state synchronization.
  * Explicit Definition of Done (DoD) requiring unit tests, TypeScript/JSDoc types, and peer code reviews before merging.

### 3.3 Collaborating with QA
* **Focus:** Zero regressions, security boundaries (BOLA/IDOR prevention), edge-case validation, and performance under peak rush hours.
* **Cadence:** QA participates in backlog grooming; test plans are written concurrently with feature development.
* **Deliverables:**
  * Acceptance test matrices covering role permissions (Student vs Faculty vs Admin).
  * Boundary testing for QR pass expiration, duplicate claims, and concurrent verification locks.
  * Cross-browser and mobile device verification (iOS Safari, Android Chrome, Desktop Chrome/Firefox).

---

## 4. Feature Enhancements for Students & Faculty

Based on our user research and existing architecture, the product roadmap incorporates the following high-impact functional enhancements:

### 4.1 Faculty-Specific Capabilities
1. **Classroom Sweep Quick-Logging:**
   * Accessible directly from the Faculty dashboard.
   * Preset dropdowns for campus buildings, lecture halls, and class time blocks.
   * Enables batch submission (e.g., "Found at Lecture Hall A podium: 1 Scientific Calculator, 1 Blue Notebook, 1 Hydro Flask").
2. **Department-Level Custody Routing:**
   * Instead of forcing immediate physical surrender to Central Security, faculty can select *"Held at College Department Office"* (e.g., *College of Science, Dean's Office, Rm 204*).
   * Generates a Department Drop-Off Slip notifying building staff.
3. **Proxy Pickup Authorization:**
   * If a faculty member claims an item (such as an office master key or laptop), they can assign a verified Student Assistant or colleague by entering their Institutional ID.
   * Both the faculty member and the proxy receive authorization records.

### 4.2 Student-Centric Enhancements
1. **Automated PII Protection (Privacy Shield):**
   * Found student IDs, cards, and documents must automatically blur or badge-over sensitive registration numbers in public catalog thumbnails to prevent identity theft.
   * Claimants must provide matching partial numbers (e.g., last 4 digits) to verify legitimate ownership.
2. **Interactive 6-Stage Claim Lifecycle:**
   * Stage 1: Claim Submitted (Timestamped)
   * Stage 2: Initial Staff Intake & Queue
   * Stage 3: Verification & Ownership Scrutiny
   * Stage 4: Claim Approved & Ready for Pickup Pass
   * Stage 5: Pickup Pass Active (72-hour retrieval window)
   * Stage 6: Item Successfully Retrieved & Signed Out
3. **Real-Time Private Clarification Chat:**
   * In-app secure communication channel allowing security officers to ask clarifying questions (e.g., *"What stickers are on the laptop lid?"*) without exchanging personal phone numbers or social media handles.
4. **Resilient Digital Pickup Pass:**
   * Encodes a signed, random, URL-safe token (no personal data). Staff send it through the claim conversation. A legacy 6-digit PIN is available during the transition.
   * Offline-friendly view allowing students to screenshot or save the pass with an unambiguous countdown timer and location map.

---

## 5. Developer Task Breakdown & Sprint Plan

> **Not in MVP:** The tasks below include Phase 2 roadmap features not defined in the current MVP architecture: the `faculty` role (DEV-101), department custody routing and proxy pickup delegation (DEV-102, DEV-106), the 6-stage claim lifecycle (DEV-105, DEV-106, DEV-108, used in place of the MVP's `claim_status` enum of `pending_review`/`approved`/`rejected`/`closed`/`withdrawn`), and client-side QR pass verification (DEV-108, see §9 — the MVP backend defers automated QR redemption and confirms handover manually by an administrator). These are documented for roadmap continuity and must not be treated as current backend contract.

This section provides actionable, technical user stories and tasks for the engineering team. Each item includes user stories, technical implementation scope, acceptance criteria, and edge cases.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        SPRINT BACKLOG OVERVIEW                         │
├─────────┬─────────────────────────────────────────────────┬────────────┤
│ Task ID │ Summary                                         │ Role / Area│
├─────────┼─────────────────────────────────────────────────┼────────────┤
│ DEV-101 │ Add Faculty Role & Department Profile Extension │ Auth / DB  │
│ DEV-102 │ Implement Classroom Sweep Quick-Report Flow     │ Frontend   │
│ DEV-103 │ Granular Building, Hall & Room Filter Engine    │ Full-Stack │
│ DEV-104 │ PII Privacy Masking on Public Item Listings     │ Frontend/UI│
│ DEV-105 │ Concurrency-Safe Claim Approval with Lock       │ Backend/API│
│ DEV-106 │ Proxy Pickup Delegation in Retrieval Passes     │ Full-Stack │
│ DEV-107 │ Real-Time In-App Messaging Polling & Badges     │ Frontend   │
│ DEV-108 │ Security Officer In-Person Verification & Sign  │ Full-Stack │
└─────────┴─────────────────────────────────────────────────┴────────────┘
```

---

### Epic 1: Multi-Role Identity & Faculty Workflows

#### Task DEV-101: Role Expansion & Profile Schema Update
* **User Story:**  
  *As a faculty member or instructor, I want my university role and department affiliation recognized upon login so that I can access teacher-specific drop-off and custody workflows.*
* **Scope & Implementation Details:**
  * **Frontend (`src/context/AuthContext.jsx`):**
    * Expand `role` union type: `'student' | 'faculty' | 'admin'`.
    * Add `MOCK_FACULTY_USER` with fields: `id: 'usr_fac_99201'`, `employeeId: 'EMP-7812'`, `fullName: 'Prof. Maria Santos'`, `department: 'College of Computer Studies'`, `title: 'Associate Professor'`, `badge: 'Verified Faculty'`.
    * Update login simulator to accept faculty credentials (e.g. `EMP-` prefix or explicit role toggle).
  * **Backend / Model Alignment (`src/models/index.js` & `backend/app/models/user.py`):**
    * Update User entity to include `role` enum (`student`, `faculty`, `staff`, `admin`) and nullable `department` string.
* **Acceptance Criteria:**
  1. User logging in with faculty role is routed to the adapted dashboard displaying their department and faculty badge.
  2. Protected routes allow `faculty` access to user dashboards and reporting modules.
  3. Auth session persists across browser page reloads in `localStorage` without state corruption.
* **Edge Cases & Failure Modes:**
  * User with missing role defaults safely to `'student'` without crashing the navigation bar.

---

#### Task DEV-102: Classroom Sweep & Department Intake Form
* **User Story:**  
  *As a professor finishing a lecture, I want to quickly report one or more items left behind in my classroom in under a minute so that I don't delay my next class or carry abandoned belongings around.*
* **Scope & Implementation Details:**
  * **Frontend (`src/components/dashboard/ReportFoundModal.jsx`):**
    * Add a toggle for **"Classroom Sweep / Quick Batch"** when `user.role === 'faculty'`.
    * Provide dynamic item rows allowing entry of 1 to 5 items with Title, Category, and brief description.
    * Pre-populate building and room based on the teacher's schedule or a quick-select campus room picker.
    * Add custody options:  
      * `[x] Kept at Department Office (specify room)`  
      * `[ ] Surrendered to Central Security`  
      * `[ ] Kept with Instructor (will bring to next class)`
    * Wire form submission to `foundItemsService.js` -> `createBatchFoundReport()`.
* **Acceptance Criteria:**
  1. Professor can fill in classroom number, snap or upload photos, list items, and submit in fewer than 4 clicks.
  2. Submissions appear immediately in the professor's "My Reports" tab with status `Submitted / Under Review`.
  3. Administrators see an indicator flag marking the item as *Faculty Classroom Sweep* with department custody notes.
* **Edge Cases & Failure Modes:**
  * Image upload failure on one item does not drop the text details of the remaining items.
  * Form prevents accidental modal dismissal (with confirmation alert) if user has entered data.

---

### Epic 2: Public Discovery, Filtering & Privacy Shield

#### Task DEV-103: Granular Campus Location Indexing & Search
* **User Story:**  
  *As a student or teacher who lost an item, I want to filter catalog items by specific campus building, floor, and room so that I can immediately narrow down items found where I had class.*
* **Scope & Implementation Details:**
  * **Frontend (`src/pages/BrowseFoundItemsPage.jsx`):**
    * Introduce a secondary filter bar for **Campus Location**:
      * Building Dropdown (e.g., *Main Academic Complex*, *Engineering Sciences Building*, *University Library*, *Student Center & Cafeteria*, *Athletic Gymnasium*).
      * Sub-location / Room selector (e.g., *2nd Floor Quiet Study*, *Room 304 Lecture Hall*, *Chemistry Lab 2*).
      * Date range picker: *Today*, *Past 3 Days*, *Past Week*, *All Time*.
    * Connect filter state to URL search parameters (`?building=eng&room=304&category=electronics`) for shareable links.
  * **Backend Service (`src/services/foundItemsService.js`):**
    * Update query filtering logic to evaluate `location_building` and `location_room`.
* **Acceptance Criteria:**
  1. Selecting a building instantly updates the filtered items grid using TanStack Query caching.
  2. Search input matches both item title, category keywords, and exact room numbers.
  3. Clear all filters button returns the catalog to the default state in one click.
* **Edge Cases & Failure Modes:**
  * Location query with no matching items renders a friendly empty-state card with a prominent "Report a Missing Item" prompt.

---

#### Task DEV-104: PII Privacy Masking & Redaction Pipeline
* **User Story:**  
  *As a student whose lost ID card or wallet was found, I want sensitive personal data hidden on the public catalog so that other individuals cannot harvest my personal information or impersonate me.*
* **Scope & Implementation Details:**
  * **Frontend (`src/components/common/ItemCard.jsx` & `src/pages/BrowseFoundItemsPage.jsx`):**
    * When `category === 'IDs & Wallets'`, display an informative privacy shield banner:  
      *`[Protected ID] For security, institutional ID numbers and personal addresses are obscured.`*
    * Item title is normalized to generic format: e.g., *"Student ID Card (College of Engineering)"* instead of full name and full ID number.
    * High-resolution photo modal obscures the barcode/QR code and student ID number with a CSS blur overlay or placeholder banner unless viewed by an Administrator.
* **Acceptance Criteria:**
  1. No unmasked 9-digit or 10-digit student ID numbers are exposed in public catalog views.
  2. Public image thumbnails render with safety banners for identity documents.
  3. Admins retain ability to inspect full unmasked high-resolution photos in `AdminClaimReviewPage.jsx` to verify claimant credentials.
* **Edge Cases & Failure Modes:**
  * Text descriptions submitted by finders containing phone numbers or ID numbers must be stripped or flagged prior to public catalog publication.

---

### Epic 3: Verification, Concurrency & Handoff Operations

#### Task DEV-105: Concurrency-Safe Claim Approval Engine
* **User Story:**  
  *As an administrator reviewing multiple claims for the same high-value item, I need the system to lock the item during my review and automatically reject conflicting claims once approved to prevent duplicate handovers.*
* **Scope & Implementation Details:**
  * **Backend / API Service (`src/services/adminService.js` & `backend/app/api/v1/endpoints/claims.py`):**
    * Enforce atomic approval transaction:
      1. Acquire row-level lock on item record (`SELECT ... FOR UPDATE`).
      2. Verify item status is currently `active` or `in_review`.
      3. Set approved claim to `stage = 4 (Approved / Retrieval Authorized)`.
      4. Auto-update competing pending claims for the same item to `stage = -1 (Rejected)` with standardized rejection reason: *"Item has been verified and awarded to another claimant with matching proof."*
      5. Generate cryptographic `passCode` (24-char URL safe) and `passExpiresAt` (72 hours from approval).
      6. Append audit log entry in `ClaimTimelineEntry`.
  * **Frontend (`src/pages/AdminClaimReviewPage.jsx`):**
    * Add clear modal confirming: *"Approving this claim will automatically decline 2 other pending claim(s) for this MacBook Air. Are you sure?"*
* **Acceptance Criteria:**
  1. Approving one claim immediately moves competing claims to rejected with timestamped timeline entries.
  2. Prevents race condition if two admins click approve simultaneously.
  3. Notification sent via `notificationsService` to both the approved claimant and rejected claimants.
* **Edge Cases & Failure Modes:**
  * Database lock timeout handles gracefully by alerting the administrator to refresh the page.

---

#### Task DEV-106: Digital Retrieval Pass & Proxy Delegation
> **Status:** QR pass delivered as the QR handover (`api-design.md` section 20). The 6-digit PIN described below is implemented as a legacy option behind `PICKUP_PIN_ENABLED` and is being retired; countdown, pass ID and proxy delegation remain Phase 2.
* **User Story:**  
  *As a verified claimant (student or professor), I want a secure digital pass with an unambiguous countdown and the option to name an authorized proxy, so that pickup is hassle-free even if I have class.*
* **Scope & Implementation Details:**
  * **Frontend (`src/pages/RetrievalPassPage.jsx`):**
    * Render QR code encoding the secure URL: `https://campus-retrieval.edu/admin/verify-pass?code={passCode}`.
    * Prominently display:
      * Human-readable Pass ID (e.g., `PASS-2026-0891`)
      * 6-digit Security Counter PIN (e.g., `582-901`)
      * Designated Custody Station & Operating Hours (e.g., *Campus Security Hub, Ground Floor Admin Wing, 8:00 AM - 5:00 PM*)
      * Live Countdown Badge: e.g., *"Valid for 47 hrs 23 mins"*.
    * **Proxy Authorization Section:**
      * Claimant can click *"Authorize a Representative for Pickup"*.
      * Input fields: Representative Full Name, Institutional ID, and Relationship.
      * Generates a dual-signature pass stating: *"Authorized for release to Jane Smith (ID: 2023-4412) on behalf of Prof. Santos"*.
  * **Service Layer (`src/services/claimsService.js`):**
    * Store proxy metadata inside `pickupPass.authorizedProxy` object.
* **Acceptance Criteria:**
  1. Pass renders cleanly on all mobile screens with high contrast for outdoor sunlight scanning.
  2. Expired passes display an unambiguous red alert: *"Pass Expired on [Date]. Please contact security desk."*
  3. Proxy authorization details appear in both the student pass view and the admin verification scanner screen.
* **Edge Cases & Failure Modes:**
  * Pass accessed after item has already been retrieved displays *"Item Handed Over — Retrieval Receipt #REC-XXXX"*, preventing reuse.

---

#### Task DEV-107: Real-Time Clarification Messaging Engine
* **User Story:**  
  *As a claimant and a security officer, I want to exchange private messages within the claim page so that missing proof (e.g., proof of purchase or serial number) can be provided quickly without external emails or phone calls.*
* **Scope & Implementation Details:**
  * **Frontend (`src/components/dashboard/ClaimMessagesThread.jsx`):**
    * Implement threaded message interface within claim details.
    * Support file attachment preview (e.g., uploading a photo of a receipt or backup serial number).
    * Show read receipts and automated status change notes in the chat feed (e.g., *"Officer Cruz requested additional proof of ownership"*).
    * Polling interval configured at 10 seconds via TanStack Query when chat modal is open.
  * **Backend Service (`src/services/messagesService.js`):**
    * Ensure strict authorization: only the claim owner and active administrators can read or post messages.
* **Acceptance Criteria:**
  1. Messages appear chronologically with distinct visual styling for Admin vs Claimant.
  2. Unread message count badges reflect in the top navigation header and sidebar.
  3. System messages (e.g., status changes) are clearly styled as non-user divider events.
* **Edge Cases & Failure Modes:**
  * Sending an empty message is disabled.
  * Offline disconnection displays an unobtrusive warning badge.

---

#### Task DEV-108: In-Person Physical Handover & Receipt Generation
> **Status:** QR scan, claim review, mandatory physical-ID confirmation, one-time release and the manual fallback (with reason) are delivered. Camera and handheld scanners are supported. Officer notes at release and printable receipts remain Phase 2. The handover is recorded in the claim status history, the audit log and `handover_tokens`.
* **User Story:**  
  *As a security officer at the custody window, I want to scan a claimant's QR pass, verify their physical student/faculty ID, and log the release so that our office has a legally compliant chain-of-custody audit trail.*
* **Scope & Implementation Details:**
  * **Frontend (`src/pages/AdminVerifyPassPage.jsx`):**
    * Input field for camera QR scan or manual Pass Code / PIN entry.
    * Once validated, display verification modal:
      * Item Title, Photo, and Custody Location.
      * Registered Claimant Name vs Presented Physical ID verification checkbox.
      * If proxy is designated, display representative details and require physical inspection of proxy's institutional ID.
      * Officer notes and release confirmation button: *"Confirm Handover & Release Item"*.
  * **Service Layer (`src/services/adminService.js`):**
    * Generate immutable `RetrievalReceipt` with unique `receiptNo`, `releasedAt`, `releasedBy`, and `signedBy`.
    * Update claim stage to `6 (Retrieved)` and item status to `'resolved'`.
* **Acceptance Criteria:**
  1. Valid pass displays green confirmation with full claim summary.
  2. Expired or already consumed pass displays immediate red rejection alert with timestamp of prior release.
  3. Release generates printable/downloadable digital receipt for both officer and claimant.
* **Edge Cases & Failure Modes:**
  * Multiple scans of the same pass after release are blocked and logged as duplicate attempts.

---

## 6. Definition of Done (DoD) & QA Quality Gates

Every feature must meet the following criteria before being signed off by the Product Manager and QA:

1. **User Experience & Accessibility:**
   * Mobile-responsive on viewports down to 360px width.
   * Color contrast meets WCAG 2.1 AA standards (minimum 4.5:1 for body copy).
   * Interactive states (hover, focus-visible, active, disabled) clearly styled.
2. **Code & Architecture Hygiene:**
   * Pure functional React components with proper hook dependencies.
   * TanStack Query cache keys organized predictably: `['claims', ...]` and `['found-items', ...]`.
   * Zero sensitive credentials or plain-text PINs logged in client-side console.
3. **Data Integrity & Security:**
   * Role-based access control verified: students cannot view admin endpoints or other students' private claims.
   * Client-side inputs sanitized; file uploads validated against size limits (5MB) and mime-types (`image/jpeg`, `image/png`, `image/webp`).
4. **Documentation:**
   * JSDoc annotations maintained on all exported functions in `src/services/`.
   * Release notes updated for cross-team visibility.

---

## 7. Sprint Timeline & Rollout Roadmap

```
Sprint 1: Multi-Role Foundation & Discovery (Days 1 - 10)
├── DEV-101: Faculty Role & User Context Extension
├── DEV-103: Granular Building & Room Location Filters
└── DEV-104: PII Privacy Masking on Public Item Cards

Sprint 2: Faculty Workflows & Rapid Reporting (Days 11 - 20)
├── DEV-102: Classroom Sweep & Quick-Intake Modal
├── DEV-107: Real-Time In-App Clarification Messaging
└── Internal Usability Testing with 5 Students & 3 Professors

Sprint 3: Verification, Locking & Pass Security (Days 21 - 30)
├── DEV-105: Concurrency-Safe Claim Approval Engine
├── DEV-106: Digital Retrieval Pass & Proxy Delegation
└── DEV-108: Admin Counter Verification & Handover Receipts

Sprint 4: End-to-End Hardening & Campus Pilot (Days 31 - 40)
├── Comprehensive Security & IDOR Penetration Testing
├── Security Desk Hardware Scanner & Tablet Testing
└── Pilot Launch in College of Computer Studies & Main Library
```

---

*This document serves as the formal product roadmap and engineering contract. All pull requests, design mockups, and test suites must trace back to the user stories and acceptance criteria defined above.*

---

## 8. Architecture, API & Database Alignment Matrix

To prevent implementation drift between the frontend SPA (`frontend/src/`) and the backend FastAPI specification (`docs/api-design.md` & `docs/database-design.md`), every task maps directly to established endpoints, database tables, and security rules:

| Task ID | Primary Frontend Files | Backend Endpoints (`api-design.md`) | Database Tables & Rules |
|---|---|---|---|
| **DEV-101** | `src/context/AuthContext.jsx`, `src/models/index.js` | `GET /api/v1/auth/me`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me` | `users` table (`role` enum extended to support `faculty`, nullable `department` column). |
| **DEV-102** | `src/components/dashboard/ReportFoundModal.jsx`, `src/services/foundItemsService.js` | `POST /api/v1/reports` (multipart photo upload), `GET /api/v1/users/me/reports` | `item_reports`, `item_photos` (dual-parent XOR constraint `chk_photo_single_parent` linking to `report_id` prior to approval). |
| **DEV-103** | `src/pages/BrowseFoundItemsPage.jsx`, `src/services/foundItemsService.js` | `GET /api/v1/items/search`, `GET /api/v1/items` | `items` table (`item_status = 'active'` enforced for non-admins; indexed by `location_building`, `location_room`, `category`). |
| **DEV-104** | `src/components/common/ItemCard.jsx`, `src/pages/AdminClaimReviewPage.jsx` | `GET /api/v1/items/{item_id}/photos` (15-min signed URLs) | `item_photos` (magic-byte image validation on upload; public cards mask institutional ID numbers; admins view unmasked evidence). |
| **DEV-105** | `src/pages/AdminClaimReviewPage.jsx`, `src/services/adminService.js` | `GET /api/v1/items/{item_id}/claims` (**Admin strictly**), `PATCH /api/v1/claims/{claim_id}/review` | `claims`, `claim_status_history` (pessimistic lock `SELECT ... FOR UPDATE`; `ClaimStatusHistoryPublicResponse` redacts internal staff notes). |
| **DEV-106** | `src/features/claims/HandoverQrCard.jsx`, `ClaimMessagesThread.jsx`, `src/services/claimsService.js` | `GET /api/v1/claims/{claim_id}/handover`, `POST /api/v1/claims/{claim_id}/handover/send` | `handover_tokens` (random handle, 72-hour `expires_at`, `revoked_at`, `redeemed_at`; one open token per claim), `claim_messages.kind = 'handover_qr'`. Proxy delegation: Phase 2. |
| **DEV-107** | `src/components/dashboard/ClaimMessagesThread.jsx`, `src/services/messagesService.js` | `GET /api/v1/claims/{claim_id}/messages`, `POST /api/v1/claims/{claim_id}/messages` | `claim_messages` (strict participant + admin authorization; BOLA/IDOR checks on every request). |
| **DEV-108** | `src/features/admin/ScanHandover.jsx`, `HandoverQueue.jsx`, `src/services/adminService.js` | `POST /api/v1/handover/scan`, `POST /api/v1/claims/{claim_id}/handover/confirm`, `PATCH /api/v1/items/{item_id}/status` | `handover_tokens` (`redeemed_by_user_id`, `id_verified_at`), `claims` (`closed`), `items` (`resolved`), `claim_status_history` (administrator, time, manual reason). |

---

## 9. Frontend-to-Backend Reconciliation Note (MVP vs. Phase 2)

Developers and AI agents should note an important distinction between the current frontend prototype and the remediated backend architecture (`docs/documentation-review.md`, `AUD-CRIT-005`):

1. **Current Frontend:** `AdminVerifyPassPage.jsx` and `RetrievalPassPage.jsx` were not built as separate pages. The QR pass is `HandoverQrCard.jsx` (claim page) and a QR message in the claim conversation (`ClaimMessagesThread.jsx`). Staff scan in the Handover tab (`ScanHandover.jsx`, with `QrCameraScanner.jsx`) and send the code from the claim page, the claim conversation or the Handover tab. The legacy PIN screens (`PickupPinCard.jsx`, `VerifyPinForm.jsx`) show only while `PICKUP_PIN_ENABLED=true`.
2. **Authoritative Backend Rule (reverses AUD-CRIT-005's deferral):** QR redemption is implemented as a two-step flow instead of a single `POST /api/v1/claims/redeem`:
   * `POST /api/v1/claims/{claim_id}/handover/send` creates a signed, 72-hour QR and posts it in the claim thread (the previous code is revoked).
   * `POST /api/v1/handover/scan` retrieves the claim and the claimant for review and never releases the item.
   * `POST /api/v1/claims/{claim_id}/handover/confirm` releases it once, and only with `id_verified = true` (the officer checked the physical ID).
   * `GET /api/v1/claims/{claim_id}/qr` remains a legacy informational card.
3. **Manual fallback:** `PATCH /api/v1/items/{item_id}/status` to `resolved` still works when the QR cannot be scanned, but now requires `id_verified = true` and a reason, and ends in the same one-time state as the QR path.
4. **PIN handover verification** (claim-scoped counter PIN, hashed, 5 attempts / 30 s lockout) is legacy. It is kept behind `PICKUP_PIN_ENABLED` for rollback and is removed by a later, separately approved migration. See `api-design.md` section 19.


---

## 10. Product Success Metrics (Campus Pilot KPIs)

To measure whether the platform genuinely improves life for students, teachers, and security staff during the Phase 4 pilot, we track four core metrics:

1. **Faculty Intake Speed:** Median time to submit a Classroom Sweep report is **under 60 seconds** from modal open to confirmation.
2. **Claim Resolution SLA:** **80% of valid claims** progress from Stage 1 (Submitted) to Stage 4 (Retrieval Authorized) within **24–48 hours**.
3. **Zero PII Exposure:** **0 incidents** of unmasked student ID numbers, home addresses, or internal staff notes leaking to unauthorized users.
4. **Item Recovery Rate:** Measurable increase in successful handovers (Stage 6: Retrieved) vs. unclaimed items archived at semester end.

---

## 11. MVP Delivery Status (reconciled with the implementation)

The frontend file names used in §5 and §8 (`AuthContext.jsx`, `ReportFoundModal.jsx`, `BrowseFoundItemsPage.jsx`, `ItemCard.jsx`, `AdminClaimReviewPage.jsx`, `ClaimMessagesThread.jsx`, `src/services/*`, `src/models/index.js`) come from the original prototype and do not exist. The implemented equivalents are:

| Spec name | Implemented in |
|---|---|
| `src/services/*` | `frontend/src/api/services/` (`itemsService.js`, `claimsService.js`, `reportsService.js`, `messagesService.js`, `qrService.js`, `usersService.js`, `authService.js`) |
| `AuthContext.jsx` | `frontend/src/auth/` (Clerk identity, `CurrentUserProvider.jsx`, route guards) |
| `ReportFoundModal.jsx` | `frontend/src/features/reports/ReportFormPage.jsx` |
| `BrowseFoundItemsPage.jsx`, `ItemCard.jsx` | `frontend/src/features/items/ItemSearchPage.jsx`, `ItemResultCard.jsx`, `ItemFilters.jsx` |
| `AdminClaimReviewPage.jsx` | `frontend/src/features/admin/AdminItemClaimsPage.jsx`, `ClaimsReviewQueue.jsx` |
| `ClaimMessagesThread.jsx` | `frontend/src/features/claims/ClaimMessagesThread.jsx` |
| `AdminVerifyPassPage.jsx`, `RetrievalPassPage.jsx` | Not built. Handover is `HandoverQueue.jsx` (admin) and the pickup card is `QrPickupCard.jsx` (student) |
| `location_building`, `location_room` columns | Not built. One `location_found_or_lost` text column; see DEV-103 below |

| Task | MVP status | What exists | Deferred to Phase 2 |
|---|---|---|---|
| DEV-101 faculty role | Phase 2 (§5 banner) | `student` and `administrator` only | Faculty role, department field |
| DEV-102 classroom sweep | Phase 2 | Single-item report form (`POST /reports`) | Batch intake, department custody options |
| DEV-103 location filters | **MVP, delivered with one scope decision** | Building filter (substring on location), "Found" date presets (today, 3 days, week) mapped to `found_from`/`found_to`, keyword search that also matches room numbers, filter state in the URL, one-click clear, empty state with a "Report a missing item" link | Separate floor/room pickers and `location_building`/`location_room` columns. They need a schema change and a controlled location list that the approved database design does not contain |
| DEV-104 privacy shield | **MVP, delivered** | No photos and masked numbers of 6 or more digits for sensitive items everywhere students see them (catalog, claims, QR card, e-mail, search filters); e-mail addresses and phone numbers masked in all student-facing item text; admins see everything. Details: `security-design.md` §20.1 | Blur overlays on photos (students get no photo at all, which is stricter), OCR of photo contents |
| DEV-105 concurrency-safe approval | **MVP, delivered** | Item row lock, atomic auto-rejection of competing claims, 409 for the loser, bounded lock wait with a "refresh" 409, confirmation dialog stating how many competing claims will be rejected (`AdminItemClaimsPage.jsx`), e-mail to all affected claimants | In-app notification inbox (§6.9 of the API design) |
| DEV-106 retrieval pass and proxy | **QR pass delivered; rest Phase 2** | Signed 72-hour QR sent by staff in the claim conversation, shown only to the claimant, revoked when re-sent; informational card kept; legacy PIN behind `PICKUP_PIN_ENABLED` | Pass ID, countdown, proxy delegation, receipts |
| DEV-107 messaging | **MVP core delivered; extras deferred by decision** | Private claimant-admin thread, 10-second polling, strict participant checks, closed thread after withdrawal or handover, e-mail to the claimant when staff write (no message body in the mail) | File attachments, read receipts, unread-message badges, system-event messages in the thread. None is in the approved API or database design (`claim_messages` has only `content`); each needs new columns or tables and endpoints. Status changes are visible in the claim timeline (`ClaimTimeline.jsx`) |
| DEV-108 officer verification | **QR verification delivered; rest Phase 2** | Scan (handheld or camera) retrieves item and claimant without releasing; administrator confirms the physical ID; one-time release in one transaction; manual fallback with ID check and reason; every send, scan, refusal and confirmation audited | Officer notes at release, printable receipts |

The deferrals marked "by decision" were made because the approved API and database designs, which `documentation-review.md` records as the contract, do not contain them. If the project owner wants them in the MVP, they need a design change first, then a migration.

