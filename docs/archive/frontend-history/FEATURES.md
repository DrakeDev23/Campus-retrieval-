> **Historical design notes.** This file describes an earlier stage of the frontend and is not kept up to date. Commands, ports, routes and deployment steps here may be wrong. `frontend/README.md` is the current reference.

# Campus Retrieval - Feature Overview

## 👨‍🎓 Student Experience

### 1. Browse Lost & Found Items
**Route**: `/items`

Features:
- 🔍 Search by keyword (item name, description)
- 🏷️ Filter by category (electronics, clothing, books, etc.)
- 🏢 Filter by building/location
- 📱 Responsive grid layout (1-3 columns)
- 🖼️ Photo galleries with privacy shield for sensitive items
- 🔗 Shareable item links
- 📄 Pagination (12 items per page)

User Flow:
1. Enter keywords or select filters
2. Browse results in grid
3. Click item for full details
4. Submit claim if it's yours

### 2. Item Detail Page
**Route**: `/items/:id`

Features:
- 📸 Multi-photo gallery with thumbnails
- 🛡️ Privacy shield (blur/reveal for IDs, wallets)
- 📋 Full item details (category, location, date found, description)
- 🚨 Report incorrect/inappropriate item
- ✉️ Submit claim button

Information Displayed:
- Item title and description
- Category badge
- Found location and date
- Current status (active/claimed/resolved)
- Photo gallery
- Report option

### 3. Submit Claim
**Route**: `/items/:id/claim`

Features:
- ✍️ Detailed claim message (required)
- ✅ Character counter (500 max)
- 🔒 Privacy policy acknowledgment
- ⚡ Real-time validation
- 🎯 Direct submission

Validation:
- Minimum 20 characters
- Maximum 500 characters
- Must accept terms
- One claim per student per item

### 4. My Claims Dashboard
**Route**: `/` (student home)

Features:
- 📊 List of all claims with status
- 🏷️ Status badges (pending, approved, rejected)
- 📅 Submission timestamps
- 💬 Link to claim messages
- 📄 Pagination (5 claims per page)

Status Types:
- ⏳ Pending review (yellow)
- ✅ Approved (green)
- ❌ Rejected (red)
- 🎁 Collected (blue)

### 5. Claim Detail & Messages
**Route**: `/claims/:id`

Features:
- 📄 Full claim details
- 💬 Private message thread with staff
- 🔔 New message notifications
- ⏱️ Auto-refresh (10s polling)
- ⌨️ Keyboard shortcuts (Ctrl+Enter to send)
- 📊 Character counter (2000 max)
- 🎫 QR pickup pass (when approved)

Message Thread:
- Real-time polling
- Visual distinction (you vs staff)
- Timestamps on all messages
- Auto-scroll to bottom
- "New reply" indicator

### 6. QR Pickup Pass
**Component**: Within claim detail for approved claims

Features:
- 📱 QR code for verification
- 🔢 Human-readable reference code (8 chars)
- ⏳ Expiration countdown
- 📋 Pickup instructions checklist
- 🖨️ Print/Save PDF button
- ⏰ Valid until timestamp

Checklist:
- Go to Campus Security office
- Bring valid Student ID
- Show QR code or reference number

## 👨‍💼 Staff/Admin Experience

### 1. Admin Dashboard
**Route**: `/admin`

Features:
- 📊 Statistics overview
- 🔢 Pending claims count
- 📦 Handover queue count
- 🚨 Reports to review count
- 🗂️ Tab navigation

Tabs:
- Claims Review
- Handover Queue
- Full Catalog
- Report Review

### 2. Claims Review Queue
**Tab**: Claims Review

Features:
- 📋 List of items with pending claims
- 🔢 Claim count per item
- 🏷️ Category and status badges
- 📅 Last updated timestamps
- 🔗 Quick links to review page

Workflow:
1. See items with pending claims
2. Click to review competing claims
3. Compare claim messages side-by-side
4. Approve one or reject all

### 3. Item Claims Review Page
**Route**: `/admin/items/:id/claims`

Features:
- 🤝 Side-by-side claim comparison
- 👤 Claimant details (name, email, student ID)
- 📝 Full claim messages
- 💬 Link to message thread
- ✅ Approve button (creates pickup pass)
- ❌ Reject button
- 📄 Internal review notes (staff only)
- ⚠️ Auto-reject competing claims warning
- 🔒 Conflict detection (409 if another admin acted first)

Review Actions:
- **Approve**: Creates pickup pass, auto-rejects others, moves to handover
- **Reject**: Closes claim, notifies student

### 4. Handover Queue
**Tab**: Handover Queue

Features:
- 📦 Items awaiting pickup
- 👤 Approved claimant details
- 🎫 Pickup reference display
- 🔗 Link to claim messages
- ✅ Confirm handover button
- 📄 Optional handover note

Workflow:
1. Student arrives with ID and reference
2. Staff verifies ID matches claimant
3. Staff checks reference code
4. Staff confirms handover
5. Item → resolved, claim → collected

### 5. Full Catalog
**Tab**: Full Catalog

Features:
- 📋 All items in all statuses
- 🔍 Search by keyword
- 🏷️ Filter by status (active, claimed, resolved)
- 📄 Pagination (20 items per page)
- 🔢 Pending claim count per item
- 📅 Last updated column
- 🔗 Manage item links

Table Columns:
- Item (title, category, location)
- Status badge
- Pending claims count
- Last updated timestamp
- Manage link

### 6. Item Management Page
**Route**: `/admin/items/:id`

Features:
- 📝 Edit item details
- 📸 Photo management (upload, delete, set primary)
- 🏷️ Update status (active → claimed → resolved)
- 📄 Internal notes
- 📋 View claims and history
- ⚠️ Delete item (admin only)

Status Transitions:
- **Active**: Available for claims
- **Claimed**: Approved, awaiting pickup
- **Resolved**: Handed over or resolved otherwise

### 7. Record New Found Item
**Route**: `/admin/items/new`

Features:
- 📝 Title (required)
- 🏷️ Category (required)
- 🏢 Location found (required)
- 📅 Date found (required)
- 📄 Description (optional)
- 📸 Photo upload (optional, can add later)
- ✅ Validation and error handling

Form Fields:
- Title (max 200 chars)
- Category (dropdown)
- Location/building (text input)
- Date found (date picker)
- Description (max 2000 chars)

### 8. Photo Manager
**Component**: Within item management

Features:
- 🖼️ Grid view of all photos
- ⭐ Set primary photo
- ➕ Upload new photos (10MB max)
- 🗑️ Delete photos
- 📄 Photo count display
- ⚠️ Error handling

Supported Formats:
- JPEG, PNG, WebP
- Max 10MB per photo
- Multiple uploads allowed

### 9. Report Review Queue
**Tab**: Report Review

Features:
- 📋 List of submitted reports
- 👤 Reporter details (optional, may be anonymous)
- 📝 Report reason and description
- 🔗 Link to reported item
- ✅ Mark as resolved
- ❌ Dismiss report
- 📄 Internal notes

Report Types:
- Incorrect information
- Duplicate listing
- Inappropriate content
- Other issues

## 🎨 Design System

### Color Palette
```
Primary (Blue):
- 50:  #eff6ff (backgrounds)
- 100: #dbeafe (hover states)
- 600: #2563eb (primary actions)
- 700: #1d4ed8 (hover on primary)

Success (Green):
- 50:  #f0fdf4 (backgrounds)
- 600: #16a34a (success states)

Warning (Amber):
- 50:  #fffbeb (backgrounds)
- 600: #d97706 (warnings)

Danger (Red):
- 50:  #fef2f2 (backgrounds)
- 600: #dc2626 (destructive actions)

Neutral (Slate):
- 50:  #f8fafc (backgrounds)
- 100: #f1f5f9 (borders, dividers)
- 500: #64748b (muted text)
- 900: #0f172a (headings)
```

### Typography Scale
```
Headings:
- h1: text-2xl font-bold (24px)
- h2: text-lg font-bold (18px)
- h3: text-base font-semibold (16px)

Body:
- Default: text-sm (14px)
- Large: text-base (16px)
- Small: text-xs (12px)

Labels:
- text-xs font-semibold uppercase tracking-wide
```

### Spacing System
```
Card padding: p-5 sm:p-6
Section gaps: space-y-4 (1rem) or space-y-6 (1.5rem)
Form gaps: space-y-2 (0.5rem) or space-y-3 (0.75rem)
Grid gaps: gap-4 (1rem)
```

### Component Variants

**Buttons:**
- Primary: Blue background, white text
- Secondary: White background, slate border
- Success: Green background, white text
- Danger: Red background, white text

**Badges:**
- Status: Colored background + text
- Count: Small circular with number

**Cards:**
- Standard: White background, border, rounded-2xl
- Padded: p-5 sm:p-6
- Hover: Optional hover:shadow-lg

## 🔐 Security Features

### Authentication
- 🔑 Clerk integration (OAuth + email)
- 🔒 JWT tokens
- 🚫 Automatic logout on expiration
- 👤 Role-based access (student, administrator)

### Authorization
- 🛡️ Route protection
- 🔒 API request authentication
- 👥 Role checks on sensitive actions
- 🚫 403/401 error handling

### Privacy
- 👁️ Privacy shield for sensitive photos
- 🔒 Private message threads
- 📧 Email verification
- 🗑️ Data deletion on account removal

### Data Validation
- ✅ Client-side validation
- ✅ Server-side validation
- ✅ XSS protection (React escaping)
- ✅ CSRF protection (via Clerk)

## 📱 Responsive Breakpoints

```
Mobile:     < 640px  (1 column)
Tablet:     640-768px (2 columns)
Desktop:    768-1024px (2-3 columns)
Large:      1024-1280px (3 columns)
X-Large:    > 1280px (3+ columns)
```

## ⌨️ Keyboard Shortcuts

- **Tab**: Navigate between form fields
- **Enter**: Submit forms / activate buttons
- **Ctrl+Enter**: Send message in textarea
- **Escape**: Close modals/dialogs
- **Space**: Toggle checkboxes/radios
- **Arrow keys**: Navigate select dropdowns

## 🔔 Notification Types

### Toast Notifications
- ✅ Success (green): Action completed
- ⚠️ Warning (amber): Important info
- ❌ Error (red): Action failed
- ℹ️ Info (blue): General notification

### In-App Indicators
- 🔴 New message badge
- 🔔 "New reply received" banner
- ⏳ Countdown timers
- 📊 Status badges

## 🎯 Key User Flows

### Student Claims Item
1. Browse items → Find item → View details
2. Click "Submit claim" → Fill form → Submit
3. Wait for review → Check "My Claims"
4. Staff approves → Get QR pass
5. Go to office → Show ID + QR → Collect item

### Staff Processes Claim
1. See notification → Go to Claims Review
2. Click item → Review all claims side-by-side
3. Compare messages → Approve best match
4. Send message if needed → Wait for pickup
5. Student arrives → Verify ID + reference → Confirm handover

### Staff Records Found Item
1. Click "Record found item" → Fill form
2. Upload photos (optional) → Submit
3. Item appears in catalog → Students can claim
4. Review claims → Approve → Handover → Resolved

## 📊 Data Display Formats

### Dates
- Relative: "2 hours ago", "3 days ago"
- Absolute: "Nov 28, 2024 at 2:30 PM"
- Calendar: "November 28, 2024"

### Status
- Badge with icon and text
- Color-coded (green, yellow, red, blue)

### Counts
- "1 claim" vs "5 claims" (proper pluralization)
- Badge with count in parentheses

### References
- Monospace font
- All caps
- 8 characters (e.g., "ABCD1234")

---

**This covers all major features in the Campus Retrieval MVP!**
