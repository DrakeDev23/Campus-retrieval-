# Campus Retrieval — UI/UX Design System & Screen Specifications

**Document Status:** Design Contract (MVP)  
**Author:** Lead UI/UX Designer  
**Aligned to:** `product-manager-specification.md` §§2, 3.1, 4.2, 6, 9 · `frontend/src/features/` · `frontend/src/components/ui/` · `constants/enums.js`  
**Audience:** Frontend engineers, Product, QA, AI agents  

---

## 0. Design Intent (Read First)

Students arrive anxious (lost ID, laptop, keys) and often on a 375px phone between classes. Security officers work deskside on tablet/desktop and need fast comparison without hunting for the primary action.

| Principle | Design implication |
|---|---|
| **Low cognitive load under stress** | One primary CTA per viewport; status language is plain English; next-step copy sits next to every badge |
| **Mobile-first students / high-efficiency staff** | Student flows stack to a single column at 375px; admin queues use split panes / side-by-side cards from `md` up |
| **WCAG 2.1 AA** | Text ≥ 4.5:1; large text / UI chrome ≥ 3:1; focus rings always visible; status never color-only |
| **MVP boundary** | Design only for `student` and `administrator`. Faculty, Classroom Sweep, Proxy Pickup and the 6-stage claim metaphor live in **§5 Phase 2 Concept**. QR handover (send, scan, review, confirm) is MVP. The pickup PIN is built (§3.4 and §4.3) |

**Existing code anchors (do not invent a second visual system):**

- Shared classes: `frontend/src/components/ui/styles.js`
- Primitives: `StatusBadge`, `ConfirmDialog`, `PhotoPicker`, `Notice`, `EmptyState`, `ErrorState`, `LoadingState`
- Brand signal: campus blue + slate neutrals (`Brand.jsx`, auth `BrandPanel.jsx` blue-800 / yellow-400 accent)

---

## 1. Design Tokens (Tailwind-ready)

### 1.1 Color palette

Extend `tailwind.config.js` `theme.extend.colors` and optionally mirror as CSS variables in `index.css` for non-Tailwind surfaces (QR print card).

```js
// Proposed theme.extend.colors.campus
campus: {
  50:  '#eff6ff',
  100: '#dbeafe',
  200: '#bfdbfe',
  500: '#3b82f6', // interactive hover rim
  600: '#2563eb', // PRIMARY actions (matches current bg-blue-600)
  700: '#1d4ed8', // hover
  800: '#1e40af', // auth brand panel / deep brand
  900: '#0f172a', // display ink (also slate-900)
},
accent: {
  400: '#facc15', // yellow mark — auth/mascot only, never for status
},
```

**Surface neutrals (use Tailwind slate as-is):**

| Token | Tailwind | Use |
|---|---|---|
| `surface.canvas` | `bg-slate-50` | App shell behind content |
| `surface.raised` | `bg-white` | Cards, dialogs, filter bars |
| `surface.sunken` | `bg-slate-50` / `bg-slate-100` | Chat well, nested fact blocks |
| `border.default` | `border-slate-200` | Card / field borders |
| `border.strong` | `border-slate-300` | Secondary buttons, segmented controls |
| `text.primary` | `text-slate-900` | Headings, values |
| `text.secondary` | `text-slate-600` / `text-slate-700` | Body / help |
| `text.muted` | `text-slate-500` | Meta, timestamps |
| `text.disabled` | `text-slate-400` | Disabled chrome |

**Semantic status tokens (WCAG AA verified against white / tinted fills):**

Use both a **fill** and a **label**; never rely on hue alone — always pair with the status word from `CLAIM_STATUS_LABEL` / `ITEM_STATUS_LABEL` / `REPORT_STATUS_LABEL`.

| Semantic | Fill / Text / Border | Maps to |
|---|---|---|
| `status.pending` | `bg-amber-50` / `text-amber-800` / `border-amber-200` | `pending_review`, item `claimed` (awaiting desk) |
| `status.success` | `bg-emerald-50` / `text-emerald-800` / `border-emerald-200` | claim/report `approved`, item `active` |
| `status.danger` | `bg-rose-50` / `text-rose-800` / `border-rose-200` | `rejected` |
| `status.info` | `bg-blue-50` / `text-blue-800` / `border-blue-200` | claim `closed`, item `resolved` |
| `status.neutral` | `bg-slate-100` / `text-slate-700` / `border-slate-200` | `withdrawn`, report `cancelled`, item `archived` |
| `status.warning.banner` | `bg-amber-50` / `text-amber-900` / `border-amber-300` | Competing-claim warning, pickup notice, privacy shield |

> Contrast note: Prefer `*-800` (not `*-700`) for badge label text on `*-50` fills to keep ≥ 4.5:1. Update `StatusBadge` / `ItemStatusBadge` tones accordingly.

**Interactive:**

| State | Spec |
|---|---|
| Primary button | `bg-blue-600` → hover `bg-blue-700` → disabled `opacity-50` |
| Danger button | `bg-rose-600` → hover `bg-rose-700` |
| Success button | `bg-emerald-600` → hover `bg-emerald-700` (handover confirm only) |
| Focus ring | `focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2` |
| Focus on dark brand | `focus-visible:ring-yellow-400 focus-visible:ring-offset-blue-800` (auth panel only) |
| Invalid field | `aria-[invalid=true]:border-rose-400` + `text-rose-700` hint |
| Overlay scrim | `bg-slate-900/50` |

### 1.2 Typography

Keep system / Tailwind defaults for MVP engineering velocity, but establish a **scale and roles** so stress-reading stays consistent. Prefer a single geometric sans already loading with the app (do not introduce Inter as a new “AI default” face if a campus face is available later).

| Role | Classes | Notes |
|---|---|---|
| Display / Hero | `text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900` | Landing only |
| Page title | `text-2xl font-bold text-slate-900` | All app pages |
| Section title | `text-lg font-bold` or `text-base font-semibold` | Cards / queues |
| Eyebrow | `text-xs font-bold uppercase tracking-wider text-slate-400` | `styles.eyebrow` |
| Body | `text-sm leading-relaxed text-slate-600|700` | Default copy |
| Meta | `text-xs text-slate-500` | Timestamps, locations |
| Mono reference | `font-mono text-xl|3xl font-bold tracking-widest text-slate-900` | `pickup_reference` |
| Category chip | `text-xs font-semibold uppercase tracking-wide text-blue-700` | Catalog / admin |

**Line length:** Student reading columns max ~65ch (`max-w-2xl` / `max-w-3xl` on forms). Admin comparison cards may be denser.

### 1.3 Spacing, radius, elevation

| Token | Value | Use |
|---|---|---|
| Space scale | Tailwind 1–16 (`4px` base) | Prefer `gap-3` / `gap-4` / `space-y-6` |
| Page gutter | `px-4 sm:px-6` | Match `PublicLayout` / `AppLayout` |
| Card radius | `rounded-2xl` | Raised surfaces |
| Control radius | `rounded-lg` / `rounded-xl` | Buttons, fields |
| Badge radius | `rounded-md` | StatusBadge |
| Dialog | `rounded-2xl shadow-xl` + `max-w-md` | ConfirmDialog |
| Elevation | Border-first (`border-slate-200`); shadow only on dialogs, hero search, hover catalog cards | Avoid multi-layer glow |

### 1.4 Motion (presence, not noise)

Ship 2–3 intentional motions only:

1. **Focus / CTA press** — 150ms color transition on primary buttons (already present).
2. **Hero search empty shake** — existing `animate-shake` on invalid empty submit.
3. **Status timeline node** — soft fade-in of newest history row when claim status changes (`transition-opacity duration-200`).

No continuous pulse except the landing “official portal” live dot. No glow.

### 1.5 Breakpoints & layout grid

| Breakpoint | Student | Admin |
|---|---|---|
| `375–639` (`default`) | Single column; filter **drawer**; sticky primary CTA when claiming | Queues stack; review panel opens full-width below list |
| `640–767` (`sm`) | Two-up quick actions | Same |
| `768–1023` (`md`) | Filters become inline bar | Reports: list \| panel; claims: 2-up cards |
| `1024+` (`lg`/`xl`) | Dashboard 2/3 + 1/3 | Catalog table; claims up to 3-up; side-by-side evidence |

---

## 2. Component Library Specs

All components already exist under `frontend/src/components/`. Specs below are the **target contract** — implement deltas against these files, do not fork duplicates.

### 2.1 `StatusBadge` (`components/ui/StatusBadge.jsx`)

**Purpose:** Single source of truth for claim / report / item status chrome.

| Prop | Type | Notes |
|---|---|---|
| `tone` | `pending \| success \| danger \| info \| neutral` (alias existing green/amber/blue/red/gray) | Map feature badges through this |
| `children` | node | Always the human label from enums |

**Visual:** `inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap` + tone classes from §1.1 (`*-800` text).

**A11y:** Badge text is the status name — sufficient without `aria-label`. Do not animate color changes without also updating the text.

**Domain wrappers (keep):**

| Wrapper | File | Tone map |
|---|---|---|
| `ClaimStatusBadge` | `features/claims/ClaimStatusBadge.jsx` | pending→amber, approved→green, rejected→red, closed→blue, withdrawn→gray |
| `ReportStatusBadge` / `ReportTypeBadge` | `features/reports/ReportStatusBadge.jsx` | pending→amber, approved→green, rejected→red, cancelled→gray; type found→blue / missing→gray |
| `ItemStatusBadge` | `features/items/ItemStatusBadge.jsx` | active→green, claimed→amber, resolved→blue, archived→gray |

**Mandatory companion copy:** Whenever a student sees a claim badge, render `CLAIM_STATUS_HELP[status]` within 1 spacing unit (already on `ClaimDetailPage`).

### 2.2 `ConfirmDialog` (`components/ui/ConfirmDialog.jsx`)

**Anatomy:** Scrim → dialog (`role="dialog"` `aria-modal`) → title → body → Cancel + Confirm.

| Prop | Spec |
|---|---|
| `tone` | `primary` (blue) or `danger` (rose). Success handovers may pass primary with success-labeled confirm, or use `successButton` via a future `tone="success"` — prefer keeping handover on the page button + dialog primary for consistency |
| `busy` | Disables dismiss, Escape, scrim click; confirm shows `Working...` |
| Focus | On open → confirm; on close → restore previous focus (already implemented) |

**Copy patterns:**

| Context | Title | Confirm | Body must include |
|---|---|---|---|
| Approve claim (competitors) | `Approve {Name}'s claim?` | `Approve claim` | Amber warning: *N other pending claim(s) will be rejected automatically* |
| Reject claim | `Reject {Name}'s claim?` | `Reject claim` | Note that staff notes stay internal |
| Withdraw claim | `Withdraw this claim?` | `Withdraw claim` | Irreversible; item stays claimable by others |
| Confirm handover | `Confirm handover?` | `Item handed over` | Claimant name + item title + ID check reminder |
| Cancel pending report | `Cancel this report?` | `Cancel report` | Only while `pending_review` |
| Archive item | `Archive this item?` | `Archive item` | Removes from public catalog |

### 2.3 `PhotoPicker` (`components/ui/PhotoPicker.jsx` + `photoFile.js`)

**Constraints (product DoD):** max **5 MB**; MIME `image/jpeg`, `image/png`, `image/webp`.

| State | UI |
|---|---|
| Idle | Label + native file control + hint `JPEG, PNG or WebP, up to 5 MB.` (`text-slate-500`) |
| Client reject (type) | Hint → `text-rose-700`: `Choose a JPEG, PNG, or WebP image.` · `aria-invalid` |
| Client reject (size) | `Photos must be 5 MB or smaller.` |
| Client reject (empty) | `This file is empty.` |
| Server 413 / 415 | Pass `error` prop; same rose hint treatment |
| Preview | `h-28 w-36 object-cover rounded-lg border` + **Remove** (`secondaryButton`) |

**A11y:** `aria-describedby` always points at the hint/error line. Preview `alt="Selected photo preview"`.

### 2.4 `EmptyState` (`components/feedback/EmptyState.jsx`)

| Prop | Spec |
|---|---|
| `title` | `text-base font-semibold text-slate-900` |
| `message` | Optional; one sentence |
| `action` | Optional primary/secondary control (Link or button) |

**Chrome:** Dashed `border-slate-300`, `rounded-2xl`, centered, `py-16`. No illustration required for MVP.

**Canonical copy (use consistently):**

| Screen | Title | Message | Action |
|---|---|---|---|
| Catalog no matches | `No items match` | `Try another keyword or building, or report a missing item.` | `Report a missing item` → `/reports/new?type=missing` |
| Catalog empty | `No items yet` | `Nothing has been turned in yet. Check back later.` | — |
| My claims | `No claims yet` | `Browse the found catalog to claim an item that looks like yours.` | `Browse found items` |
| Pending reports queue | `No reports waiting` | `New found and missing reports from students appear here.` | — |
| Claims review queue | `No claims waiting` | `Items with pending claims appear here. Competing claims are reviewed side by side.` | — |
| Handover queue | `Nothing awaiting pickup` | `Items appear here after a claim is approved.` | — |

### 2.5 `ErrorState` (`components/feedback/ErrorState.jsx`)

Keep status→copy map. Visual: `role="alert"`, rose tinted panel, optional status chip, **Try again** only when retry can change the outcome.

| Gap to close | Spec |
|---|---|
| Focus ring on retry | Add shared `secondaryButton` / focus classes |
| 409 claim duplicate | Prefer feature-level `EmptyState` / `Notice` with link to existing claim (see Claim flow) rather than generic ErrorState alone |

### 2.6 `LoadingState` (`components/feedback/LoadingState.jsx`)

`role="status"` `aria-live="polite"` + spinner + label. Labels must be specific: `Loading claim...`, `Loading pending reports...`, never bare `Loading`.

### 2.7 Supporting primitives (reference)

| Component | Role |
|---|---|
| `Notice` | Flash / outcome banners — tones `success` / `info` / `warning` |
| `FormError` | Mutation-level error under forms |
| `Field` / `labelClass` / `fieldClass` | Form controls |
| Buttons in `styles.js` | `primaryButton`, `secondaryButton`, `dangerButton`, `successButton`, `linkClass` |

---

## 3. Student Journey & Screen Specifications

Routes from `frontend/src/routes/paths.js`.

### 3.1 Landing & Auth — `/`, `/how-it-works`, `/login`, `/register`

#### Landing (`HomePage` + `Hero`)

**Job of first viewport:** Brand + recovery path. Hierarchy (top → bottom):

1. Brand / “Official Campus Lost & Found Portal” eyebrow  
2. Headline (anxiety-aware, not marketing fluff)  
3. One supporting sentence  
4. CTA pair: **Report Lost Item** (primary) · **Browse Found Catalog** (secondary)  
5. Keyword search + **Trending** chips (`AirPods`, `Water Bottle`, `Student Card`, `Calculator`)  
6. Campus atmosphere image (full-bleed background — keep; avoid inset media cards)

**Polish rules:**

- Trending chips: min 44×44 tap target via padding; `focus-visible` ring; not pill-cluster spam — keep as text links with bullets (current pattern is fine).
- Empty search: keep shake + `role="alert"` hint.
- Do not add stats, schedules, or promo stickers onto the hero media.

#### How it works — `/how-it-works`

One job per section: Report → Match/Claim → Pickup. Three steps max. CTA at end: Browse catalog / Sign in. No Phase 2 faculty language in MVP copy.

#### Auth — `/login`, `/register`

- White + blue theme (2026 revision, supersedes the earlier blue-800/yellow split panel):
  `BrandedBackground` (`uc.jpg` + white/blue overlay, shared with the landing hero) behind a
  single centered card — `bg-white/90 backdrop-blur-md rounded-3xl shadow-2xl border border-blue-100`.
- Clear hierarchy: Campus**Retrieval** brand (`Brand size="lg"`) > Sign In/Register tabs > form title > fields > submit > switch link.
- Errors: inline under fields + clerk error summary; rose text ≥ 4.5:1.
- After auth, honor `returnPath` (claim/report deep links).

---

### 3.2 Catalog Search — `/browse-found-items` & `/browse-found-items/:itemId`

#### Search (`ItemSearchPage` + `ItemFilters`)

**Filters (DEV-103):** keyword, category (including `lab_equipment` → “Lab equipment”), building/hall (`CAMPUS_BUILDINGS`).

| Viewport | Spec |
|---|---|
| `< md` | Collapse filters into a **Filters** button opening a bottom sheet / drawer (`role="dialog"`) with Apply + Clear. Show active filter count badge on the trigger. |
| `≥ md` | Keep current inline 4-column bar |

URL remains source of truth (`?keyword=&category=&location=`).

**Result cards (`ItemResultCard`):**

- Category eyebrow, title, 2-line clamp description, location, updated time.
- Non-`active` status badge when admins browse.
- Entire card is the hit target with `focus-visible:ring-2`.

#### PII Privacy Shield (DEV-104) — required polish

When `category === 'ids_wallets'` (label **IDs & wallets**):

| Surface | Treatment |
|---|---|
| Thumbnail / gallery (public) | Image rendered with `blur-md` (or cover overlay) + corner badge **Protected ID** (`status.warning.banner` chip) |
| Card / detail banner | Notice: *For security, institutional ID numbers and personal addresses are obscured.* |
| Title | Prefer generic staff-normalized titles (e.g. “Student ID Card (College of Engineering)”); never render raw ID numbers in public UI |
| Admin views | Unmasked photos allowed on report review / item manage / claims comparison |

Badge must remain readable without relying on blur alone (text + icon). Provide `aria-label="Protected identity document; details obscured"`.

#### Item detail (`ItemDetailPage`)

- Gallery → category → title → description → fact grid (location, date).
- Primary CTA: **This looks like mine — Start claim** (only if signed-in student and item `active`).
- Secondary: back to search preserving `returnSearch`.
- If `ids_wallets`, Privacy Shield wraps gallery.

---

### 3.3 Reporting — `/reports/new`, `/reports/:reportId`

#### New report (`ReportFormPage`)

**Type switcher (segmented control)** — already present; keep language:

| Value | Label | Mental model |
|---|---|---|
| `missing` | **I lost something** | Student searching / documenting loss |
| `found` | **I found something** | Student turning an item toward security review |

**Step clarity (visual polish):**

1. Choose type (sticky context chip under H1 reflecting type)  
2. Details (`ReportFields`: title, description, location, date, category)  
3. Optional photo (`PhotoPicker` with preview)  
4. Submit → navigate to detail with success `Notice`

Pending reports: allow **edit** (same form, prefilled) and **Cancel report** (`ConfirmDialog`) while `pending_review`. Rejected/approved: read-only with status help.

#### Report detail (`ReportDetailPage`)

- Header: type badge + status badge + title.
- Photo strip, facts, staff outcome if any.
- Cancel CTA only for owner + `pending_review`.

---

### 3.4 Claim flow — `/browse-found-items/:itemId/claim`, `/claims/:claimId`

#### Submit claim (`ClaimItemPage`)

**Ownership-proof guidance (above textarea):**

> Describe details only the owner would know — stickers, wallpaper, last four digits of an ID, serial fragment, or unique wear. Do not paste full student ID numbers or passwords.

| State | UI |
|---|---|
| Validation | Min length enforced; inline rose error |
| Success | Redirect to claim detail + flash Notice |
| Duplicate (409) | `EmptyState` or warning `Notice`: *You already have an open claim on this item* + link to existing `/claims/:id` |
| Item gone (404) | EmptyState *This item can no longer be claimed* → Browse |

Withdrawn prior claims do not block a new claim (backend rule); UI should not imply permanent ban.

#### Claim detail (`ClaimDetailPage`)

**Layout:** Main column (pickup card if approved → claim message → messages) | Side column (timeline).

##### Status history timeline (`ClaimTimeline`)

Vertical spine; nodes colored by **new_status** tone. Labels:

`pending_review` → `approved` | `rejected` | `withdrawn` | `closed`

Student view: no internal `note`. Admin view: staff note in sunken box.

##### Private clarification chat (`ClaimMessagesThread`, DEV-107)

| Element | Spec |
|---|---|
| Student bubble | Right-aligned `bg-blue-600 text-white` |
| Security Staff bubble | Left-aligned `bg-white border`; sender label **Campus staff** |
| System / empty | Muted centered line |
| Unread / new | (1) Sidebar / nav badge with count on **My claims** when thread has messages newer than last visit; (2) tiny dot on claim list row; (3) optional `New` chip above first unread in thread. Poll 10s while visible. |
| Composer | Disabled when empty / pending; Ctrl+Enter to send |

Unread badge colors: `bg-rose-600 text-white` count pill — ensure contrast; announce via `aria-live` on the thread list (already `polite`).

##### Pickup QR Card (`HandoverQrCard`) and the QR message — approved claims only

Staff send the QR through the claim's Messages thread. The student opens it from the claim page or from the conversation. High contrast and a quiet zone make it scan from a phone screen outdoors.

| Element | Spec |
|---|---|
| QR | `QRCodeSVG` of the signed `qr_token`, white tile with padding, 208 px on the claim page, 176 px in the thread bubble. The code text is never printed on screen |
| Where | Card "Pickup QR code" on the claim page (above the legacy PIN card) and a green **Pickup QR code** bubble in the conversation (`data-testid="handover-qr-message"`) |
| Copy | "Show this code to staff at the lost-and-found desk **together with your student ID**." plus "Valid until {date}" |
| States | `not_sent` (waiting for staff), `active` (QR shown), `expired`, `revoked` / replaced (older bubbles say "replaced by a newer one"), `redeemed` ("the item was handed over"), `inactive`. Only `active` shows a code |
| Administrator view | Status text and the **Send pickup QR code** / **Send a new QR code** button (re-sending asks for confirmation because it revokes the old code). Administrators never see the code |
| Legacy PIN | `PickupPinCard` sits below the QR card and appears only while `PICKUP_PIN_ENABLED=true` |
| Notice | The QR identifies the claim only. It never releases the item on its own |

---

### 3.5 Student home — `/dashboard`

`WelcomeBanner` → `QuickActions` (Report lost / Report found / Browse) → `MyClaimsList` + `MyReportsList` + `ProfileCard`.

Quick actions: large tap targets, one verb each. Claim rows show status badge + unread message indicator.

---

## 4. Administrator / Security Officer Journey — `/admin`

Shell: tabbed portal (`?tab=reports|claims|handover|catalog`) with amber active tab underline (existing). Efficiency over ornament.

### 4.1 Pending Reports Queue — `?tab=reports`

**Layout:** `lg`: left oldest-first queue · right review panel. Mobile: list then full-width panel.

**Review panel must include:**

1. Photo inspection (`ReportPhotos`) — full fidelity (no privacy blur for admins)  
2. Reporter identity, type badge, location, date, description  
3. **Category override** select (all `ITEM_CATEGORY` values including `lab_equipment`)  
4. Internal `review_note` textarea (never shown to students)  
5. **Approve** (`successButton`) vs **Reject** (`dangerButton`) with `ConfirmDialog`

Empty / loading / error per §2. After approve of a *found* report, deep-link to created catalog item when API returns it.

### 4.2 Competing Claims Review — `/admin/items/:id/claims`

**Header:** Item evidence summary (category, status, location, description) + link to manage item / photos.

**Pending claims:** CSS grid `md:grid-cols-2 xl:grid-cols-3` for true side-by-side comparison of claimant proof (`claim_message`, identity, timestamps).

**Mandatory warning** (when `pending.length > 1`), persistent above the grid and repeated inside Approve dialog:

> Approving one claim automatically rejects all other pending claims for this item.

Approve path → item `claimed` + pickup reference issued; offer `Notice` link to **Handover** tab. Handle 409 with refresh + warning notice (already implemented — keep).

### 4.3 Handover Confirmation — `?tab=handover`

Cards for items in `claimed`:

**Verification checklist (visual):**

- [ ] Claimant name matches physical Student ID  
- [ ] `pickup_reference` matches student’s card / screen  
- [ ] Item description matches property in hand  

Primary path: the **Scan pickup QR code** panel (`ScanHandover`) at the top of the Handover tab.

1. A text field is focused on load. A USB or Bluetooth scanner types the code and presses Enter. The code can also be pasted. **Scan with camera** opens the phone or laptop camera (lazy loaded; needs HTTPS and permission; hidden with an explanation when no camera is available).
2. A valid code opens **Review claim before handover**: item, claimant name and e-mail, student ID on file ("Not on file" when empty), claim status and the QR's expiry, with the notice "Nothing has been released yet".
3. The administrator checks the physical ID and ticks "I checked the student's physical ID. The name (and student ID) match…". **Confirm handover** stays disabled until the box is ticked.
4. Success shows "Handover of … confirmed". The panel returns to scanning.

Refusals (expired, replaced, already used, not valid, own claim) show the server's message in a rose alert and open no review. Each card in the queue also shows the QR status and a **Send pickup QR code** button.

Fallback: **Manual handover (no QR)** (`successButton`) → dialog with the physical-ID checkbox and a required reason ("Reason for manual handover"). The confirm button stays disabled until both are given. The item becomes `resolved` and the claim `closed`; the administrator, time and reason are recorded.

Legacy: the **PIN field** (`VerifyPinForm`) appears on each card only while `PICKUP_PIN_ENABLED=true`.

### 4.4 Catalog & Photo Management — `/admin/items/new`, `/admin/items/:id`

| Capability | Spec |
|---|---|
| Create | `ItemFields` + initial photo optional |
| Photo manager | Multi-photo gallery: upload (`PhotoPicker` rules), **Set primary**, **Delete** with confirm |
| Status controls | `active` → `archived` (and other legal transitions per API) via labeled selects + confirm |
| Claims shortcut | Link to `/admin/items/:id/claims` when `pending_claim_count > 0` |

Catalog tab table: title, status badge, pending claim count, updated, manage link — dense but not cramped (`text-sm`, row hover).

---

## 5. Phase 2 Concept (Out of MVP Scope)

> Engineering must **not** mix these into MVP routes, enums, or components. Track under future epics only.

| Concept | UX sketch | Why deferred |
|---|---|---|
| **`faculty` role** | Faculty home with department badge; nav entries for sweep + proxy | MVP RBAC is `student` \| `administrator` only |
| **Classroom Sweep batch intake** | 60-second multi-row form (1–5 items), room presets, custody radio (Department / Central Security / Instructor) | No batch report API / faculty role in MVP |
| **Department custody routing** | Custody location chip on admin queues | No `department` custody fields in MVP schema |
| **Proxy Pickup** | Pass section “Authorize a representative” + dual-ID checklist on handover | No proxy metadata in MVP QR card |
| **6-stage claim lifecycle** | Stage meter 1–6 | MVP uses enum `pending_review` / `approved` / `rejected` / `withdrawn` / `closed` |
| **Single-step QR redemption** | Scanner that releases the item on scan | Not built, by design: scanning only retrieves the claim, and release needs the physical-ID confirmation (`api-design.md` §20) |

When Phase 2 opens, extend tokens with a `faculty` brand accent **other than** status amber, and add components `StageMeter`, `BatchReportForm`, `ProxyPassPanel` rather than overloading MVP claim detail.

---

## 6. Accessibility Checklist (QA gate)

- [ ] All status badges use text labels; color is redundant encoding only  
- [ ] Badge / body text contrast ≥ 4.5:1 on their fills (prefer `*-800` on `*-50`)  
- [ ] Every interactive control shows `focus-visible` ring  
- [ ] Dialogs trap focus, Escape dismisses when not `busy`, restore focus on close  
- [ ] Photo errors associated via `aria-describedby` / `aria-invalid`  
- [ ] Chat region `aria-live="polite"`; unread counts available to AT  
- [ ] Privacy Shield images expose accessible name stating content is obscured  
- [ ] Hit targets ≥ 44×44px on student mobile CTAs  
- [ ] Reduced-motion: honor `prefers-reduced-motion` by disabling shake / hover scale  

---

## 7. Engineering Mapping (implement against)

| Spec area | Primary files |
|---|---|
| Tokens / buttons | `tailwind.config.js`, `components/ui/styles.js`, `index.css` |
| Status | `components/ui/StatusBadge.jsx`, `features/*/…StatusBadge.jsx` |
| Photo | `components/ui/PhotoPicker.jsx`, `photoFile.js` |
| Feedback | `components/feedback/{Empty,Error,Loading}State.jsx` |
| Landing | `components/landingPage/Hero.jsx` |
| Catalog + PII | `features/items/Item{Filters,ResultCard,DetailPage,PhotoGallery}.jsx` |
| Reports | `features/reports/*` |
| Claims + QR + chat | `features/claims/{ClaimItemPage,ClaimDetailPage,ClaimTimeline,ClaimMessagesThread,HandoverQrCard}.jsx`, `features/admin/{ScanHandover,QrCameraScanner,HandoverQueue}.jsx`, `features/messages/{MessagesPage,ClaimChatPage}.jsx` |
| Admin | `features/admin/{ReportReviewQueue,AdminItemClaimsPage,HandoverQueue,VerifyPinForm,ItemPhotoManager,CatalogPanel,AdminItemPage}.jsx` |

---

*This document is the UI/UX contract for Campus Retrieval MVP. Screen implementations and design reviews should trace acceptance criteria back to §§1–4; Phase 2 ideas in §5 are explicitly non-blocking for current sprints.*
