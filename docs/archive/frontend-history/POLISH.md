> **Historical design notes.** This file describes an earlier stage of the frontend and is not kept up to date. Commands, ports, routes and deployment steps here may be wrong. `frontend/README.md` is the current reference.

# UI/UX Polish Checklist

## Completed Polish Items

### 🎨 Visual Polish
- ✅ Consistent spacing and padding throughout
- ✅ Proper border radius on all cards and buttons
- ✅ Smooth transitions on interactive elements
- ✅ Hover states on all clickable elements
- ✅ Loading skeletons with pulse animation
- ✅ Proper color contrast for accessibility (WCAG AA compliant)
- ✅ Consistent typography scale

### ♿ Accessibility
- ✅ All interactive elements have focus states with `focus-visible:ring-2`
- ✅ Proper ARIA labels on all forms and buttons
- ✅ Semantic HTML (nav, main, section, article, etc.)
- ✅ Screen reader support with `sr-only` where needed
- ✅ Keyboard navigation support (Enter, Ctrl+Enter for forms)
- ✅ Proper heading hierarchy (h1 → h2 → h3)
- ✅ aria-live regions for dynamic content (messages, notifications)
- ✅ aria-pressed for toggle buttons
- ✅ aria-expanded for collapsible panels
- ✅ aria-describedby for form hints

### 📱 Responsive Design
- ✅ Mobile-first CSS with progressive enhancement
- ✅ Collapsible filter panels on mobile (ItemFilters)
- ✅ Grid layouts that adapt (1 col mobile → 2 col tablet → 3 col desktop)
- ✅ Touch-friendly button sizes (min 44px touch target)
- ✅ Horizontal scroll for tables on mobile (CatalogPanel)
- ✅ Responsive images with proper aspect ratios
- ✅ Mobile-optimized navigation

### 🔄 Loading & Error States
- ✅ LoadingState component used consistently
- ✅ ErrorState component with retry functionality
- ✅ EmptyState for zero-result scenarios
- ✅ Skeleton loaders for images
- ✅ Disabled states during mutations
- ✅ Optimistic updates where appropriate
- ✅ keepPreviousData for pagination smoothness

### 💬 User Feedback
- ✅ Toast-style notices (success, warning, error)
- ✅ Confirmation dialogs for destructive actions
- ✅ "New reply" indicators in message threads
- ✅ Character counters on text inputs
- ✅ Keyboard shortcuts hint (Ctrl+Enter to send)
- ✅ Copy-to-clipboard feedback
- ✅ Form validation errors inline
- ✅ Countdown timers for QR expiration

### 🔐 Privacy & Security
- ✅ Privacy Shield for sensitive photos (IDs, wallets)
- ✅ Blur effect with reveal button
- ✅ localStorage error handling for restricted contexts
- ✅ Proper error messages without exposing internals
- ✅ Secure presigned URL handling

### 📄 Print Support
- ✅ Print styles in index.css
- ✅ Hide nav/footer when printing
- ✅ Optimize QR codes for print
- ✅ Avoid page breaks in pickup cards
- ✅ Print button on QrPickupCard

### 🎯 Interaction Polish
- ✅ Auto-scroll messages to bottom on new message
- ✅ Auto-focus search input on page load
- ✅ Keyboard shortcuts (Enter to submit, Ctrl+Enter for textarea)
- ✅ Debounced search (via form submission)
- ✅ Pagination preserves previous data during load
- ✅ Browser back/forward support via URL state
- ✅ Double-submit prevention (disabled during mutations)

### 📊 Data Presentation
- ✅ Proper date/time formatting with Intl.DateTimeFormat
- ✅ Relative timestamps (formatTimestamp utility)
- ✅ Countdown timers that update
- ✅ Proper pluralization ("1 claim" vs "2 claims")
- ✅ Truncated text with ellipsis where needed
- ✅ Empty state messages that guide next action

## Testing Checklist

### Manual Testing
- [ ] Test all forms with keyboard only (Tab, Enter, Escape)
- [ ] Test responsive design at 375px, 768px, 1024px, 1440px
- [ ] Test all loading states by throttling network
- [ ] Test all error states by disconnecting network
- [ ] Test print layout with browser print preview
- [ ] Test with screen reader (VoiceOver on Mac, NVDA on Windows)
- [ ] Test localStorage handling in private browsing mode
- [ ] Test image upload with various file types and sizes
- [ ] Test QR code display in different browsers
- [ ] Test message thread polling behavior

### Browser Compatibility
- [ ] Chrome/Edge (latest)
- [ ] Firefox (latest)
- [ ] Safari (latest)
- [ ] Mobile Safari (iOS)
- [ ] Chrome Mobile (Android)

### Accessibility Testing
- [ ] Run axe DevTools scan
- [ ] Check contrast ratios with Lighthouse
- [ ] Keyboard navigation audit
- [ ] Screen reader walkthrough

## Performance Metrics

Build output (production):
- CSS: 48.37 kB (8.36 kB gzipped)
- Vendor (React): 183.06 kB (60.24 kB gzipped)
- Vendor (Clerk): 76.84 kB (18.91 kB gzipped)
- Vendor (React Query): 41.03 kB (12.19 kB gzipped)
- App code: 178.90 kB (46.50 kB gzipped)
- Total JS: ~480 kB (147 kB gzipped)

## Known Limitations

1. **No offline support**: App requires network connection
2. **No service worker**: No push notifications or background sync
3. **No image optimization**: Large photos could be resized/compressed server-side
4. **No infinite scroll**: Using pagination instead (simpler, more predictable)
5. **No advanced search**: Basic keyword + category + location only
6. **MVP scope**: Many features intentionally scoped for MVP

## Future Enhancements

1. Add image lazy loading for better performance
2. Add skeleton loaders for better perceived performance
3. Add optimistic UI updates for more interactions
4. Add animations for route transitions
5. Add drag-and-drop for photo uploads
6. Add advanced search with date ranges
7. Add export functionality for admin reports
8. Add bulk actions for admin workflows
9. Add notification preferences
10. Add dark mode support

## Style Guide

### Colors
- Primary: Blue 600 (#2563eb)
- Success: Green 600 (#16a34a)
- Warning: Amber 600 (#d97706)
- Danger: Red 600 (#dc2626)
- Neutral: Slate 900/700/600/500/400/300/200/100/50

### Typography
- Headings: font-bold
- Body: text-sm (14px) or text-base (16px)
- Labels: text-xs font-semibold uppercase tracking-wide
- Monospace: font-mono (for reference codes)

### Spacing
- Card padding: p-5 sm:p-6
- Section gaps: space-y-4 or space-y-6
- Form gaps: space-y-2 or space-y-3

### Border Radius
- Small: rounded-lg (0.5rem)
- Medium: rounded-xl (0.75rem)
- Large: rounded-2xl (1rem)

### Focus States
- Ring: focus-visible:ring-2 focus-visible:ring-blue-500
- Outline: focus:outline-none

### Animations
- Transition: transition (all 150ms)
- Pulse: animate-pulse (loading skeletons)
