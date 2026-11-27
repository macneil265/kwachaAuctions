# Functional Spec & Backlog (Seller / Buyer / Super Admin)

This document has **two parts**:

1. **Full functional specification** you defined (Seller, Buyer, Super Admin) so agents always see the original intent.
2. A **backlog view** that maps that spec to the current codebase: what is ✅ implemented, 🟨 partial, and ❌ missing.

---

## 1. Full Functional Specification (source of truth)

### Seller

The seller's entire job is to list items, manage their auctions, and get paid.

**Dashboard Overview**

Their homepage shows at a glance: total active listings, total earnings this month, pending payouts, and any listings awaiting admin approval. A quick-action button to create a new listing is always visible.

**Listing Management**

- Create a new listing — multi-step form (category → details → photos → pricing → pay listing fee)
- Edit a draft listing before it goes to review
- View all listings grouped by status — draft, pending review, approved, active, ended, completed, cancelled
- Delete a draft listing
- Relist an item after it expires or reserve was not met
- View how many bids each listing has received and who the current highest bidder is (anonymised — country only, not name)

**Auction Controls**

- Set starting price, reserve price (hidden from buyers), Buy It Now price, and auction duration
- Cancel an active auction (with penalty rules applied — cannot cancel if bids exist without admin approval)
- Choose what to do when reserve is not met — accept the highest bid, relist, or cancel (48-hour decision window)

**Financial**

- View earnings history — completed sales, commission deducted, platform fees, net payout
- View pending escrow balances — money held waiting for buyer confirmation
- Request payout to mobile money / bank account
- View payout history — amount, date, status
- See exactly how commission was calculated on each sale

**Buyer Communication**

- Access the in-platform chat for each completed transaction (unlocked after payment enters escrow)
- Arrange handover details with the buyer
- Mark item as "Ready for Collection / Delivery"

**Dispute Handling**

- View disputes raised against their listings
- Submit evidence — photos, messages, documents
- Respond to dispute claims
- See dispute resolution outcome

**Notifications**

- New bid placed on their listing
- Listing approved or rejected by admin (with reason if rejected)
- Auction ended — winner confirmed
- Payment received into escrow
- Buyer confirmed receipt — payout released
- Dispute opened against them
- Reserve not met — decision required

**Profile & Settings**

- Edit profile — name, contact, location
- Upload ID for seller verification (optional tier)
- Change password
- Notification preferences — email, SMS, push
- Subscription plan — view current plan, upgrade to Pro or Business
- View listing fee discounts based on their plan

---

### Buyer

The buyer's job is to find items, bid, win, pay, and receive.

**Dashboard Overview**

Homepage shows: active bids with current status (winning vs outbid), auctions ending soon that they are watching, won auctions awaiting payment, and recent purchase history.

**Browsing & Discovery**

- Browse all active auctions — filter by category, price range, location, ending soon, newly listed
- Search by keyword
- View auction detail page — full item description, photos, condition, location, seller info
- View current bid, bid history (anonymised), bid count, time remaining, reserve met status
- Add to watchlist — get notified when ending soon

**Bidding**

- Place a standard bid — must meet minimum increment above current bid
- Set a proxy/max bid — system auto-bids up to their maximum without revealing the amount
- Buy It Now — instant purchase at the set price
- View their own bid history on each auction
- See real time feedback — "You are winning" / "You have been outbid" via Socket.io
- Receive outbid notifications immediately — email, SMS, push

**Winning & Payment**

- View won auctions in a dedicated "Won" section
- See full payment breakdown — winning bid + 3% PayChangu processing fee, clearly itemised
- Pay via PayChangu — redirected to payment page, funds go to escrow
- View escrow status — "Payment Held Safely"
- 72-hour payment window — penalties apply if not paid

**Post-Purchase**

- Access buyer-seller chat — unlocked after payment enters escrow
- Coordinate collection or delivery with seller
- Confirm Receipt — releases escrow funds to seller
- Open a Dispute — if item not as described, not received, or damaged
- View full transaction history with status tracker for each

**Dispute**

- Open a dispute within 48 hours of confirming receipt
- Submit evidence — photos, description of issue
- Track dispute status — open, under review, resolved
- View admin resolution outcome

**Watchlist**

- Save auctions to watchlist
- Get ending-soon alerts (1 hour before, 15 minutes before)
- Quick-bid directly from watchlist view

**Notifications**

- Outbid alert — immediately when someone bids higher
- Ending soon — auctions on watchlist
- Auction won — you are the winner
- Payment reminder — 24 hours and 4 hours before deadline
- Escrow confirmation — your payment is held safely
- Seller confirmed ready for handover
- Dispute update — new response, resolved

**Profile & Settings**

- Edit profile — name, contact, delivery address
- Change password
- Notification preferences — email, SMS, push
- View bid limits (if any applied by admin)
- View account standing — warnings, strikes, ban history

---

### Super Admin

The admin does not buy or sell. They operate the entire platform — they are the control room.

**Dashboard Overview**

The admin homepage is a real-time operations centre showing: total auctions live right now, total bids placed today, revenue today vs yesterday, new user registrations, pending approval queue count, open disputes count, and a live activity feed showing every significant event on the platform as it happens — new bid, new registration, payment received, dispute opened.

**Auction Management**

- View all auctions across all statuses — filterable, sortable, searchable data table
- Approve a pending listing — goes live immediately
- Reject a listing — must provide reason, seller is notified
- Edit any listing — correct errors, update photos, adjust details
- Force-cancel any active auction — with reason logged
- Force-extend an auction — add time manually
- Override reserve decision — if seller is unresponsive in 48-hour window
- View full bid history on any auction — all bidders, all amounts, timestamps
- Flag an auction for investigation — freezes bidding

**User Management**

- View all users — filter by role (buyer/seller), status (active/suspended/banned), registration date
- View full profile of any user — all their auctions, bids, transactions, messages, disputes
- Verify a seller — mark as verified, adds badge to their listings
- Warn a user — logged warning with reason
- Suspend a user — temporary, set duration and reason
- Ban a user permanently — with reason, user notified
- Lift a suspension or ban
- Reset a user's bid limit
- Impersonate / view-as — see the platform from that user's perspective (read-only)
- Export user list — CSV

**Financial & Revenue**

- Revenue dashboard — total revenue, broken down by stream (listing fees, commissions, processing fees), by date range, by category
- Line chart — revenue over time (daily, weekly, monthly)
- Bar chart — revenue by category
- View all transactions — filterable table, every payment on the platform
- View all escrow records — held funds, released funds, disputed funds
- View all payouts — pending, completed, failed
- Manually trigger a payout — if system fails
- Manually release escrow — in exceptional circumstances with audit log
- Refund a transaction — partial or full, logged with reason
- Export financial report — CSV, date range selectable
- View platform-wide statistics — gross merchandise value (total value of all items sold)

**Dispute Resolution Centre**

- View all open disputes — sorted by age, highest priority first
- Open a dispute case — view full detail: buyer claim, seller response, transaction history, chat logs, photos submitted
- Add admin notes to a case
- Request more information from buyer or seller
- Rule in favour of buyer — refund from escrow, item returned, strike against seller
- Rule in favour of seller — release escrow to seller, close dispute
- Partial resolution — split escrow
- Escalate a dispute — flag for legal/external review
- Close a dispute — mark resolved with outcome logged
- View dispute history — all resolved cases with outcomes

**Platform Configuration**

- Commission rates — set per subscription plan (Free 8%, Pro 6%, Business 4%)
- Listing fees — set per category
- Minimum bid increment — set globally or per category
- Anti-sniping window — set extension trigger time and extension duration
- Payment deadline — hours buyer has to pay after winning
- Reserve decision window — hours seller has to decide when reserve not met
- Escrow release window — hours after confirm receipt before payout
- Dispute window — hours buyer has to open dispute after confirming receipt
- Maintenance mode — toggle entire site offline with custom message
- Auction duration options — set which durations sellers can choose (1, 3, 5, 7 days)

**Subscription Management**

- View all active subscriptions — plan, user, billing date, status
- Cancel a subscription manually
- Issue a free subscription — grant Pro or Business to a user for a set period
- View subscription revenue — MRR (monthly recurring revenue) chart
- Configure plan features and limits
- ✅ Configure plan features and limits with structured limit breakdowns plus an advanced JSON editor for custom fields.
- ✅ Subscriber catalog and pricing tiers now drive both the seller dashboard cards and the public homepage showcase so visitors can explore the Free/Pro/Business offerings with live data.
- ✅ Admin catalog CRUD + API surfaced under `/admin/dashboard/subscriptions` so operations can tweak pricing, listing fee, perks, and limits without touching code.
- ✅ Seller dashboard now surfaces the Free/Pro/Business tiers with listing fees, perks, and billing status so merchants can understand upgrade options.

**Notifications & Announcements**

- Send a platform-wide announcement — appears as notification to all users
- Send targeted notification — to a specific user or group (all sellers, all buyers)
- View notification delivery log — sent, delivered, failed
- Configure automated notification triggers — which events send which notifications

**Content Moderation**

- Review flagged listings — reported by users or auto-flagged
- Remove prohibited items
- View report history — who reported what and when
- Configure prohibited keywords — auto-flag listings containing them

**Analytics & Reporting**

- Auction performance — average bids per auction, average final price vs estimated value, sell-through rate (percentage of auctions that result in a sale)
- Category performance — which categories generate most revenue, most bids, most disputes
- User growth — new registrations over time, buyer vs seller breakdown
- Seller leaderboard — top sellers by volume and revenue
- Buyer activity — most active bidders
- Geographic distribution — where are your users located (Malawi regions)
- Conversion funnel — listings created → approved → bids placed → completed sale
- Export any report as CSV

**System & Audit Log**

- View full audit log — every admin action logged with timestamp, admin ID, and what changed
- View system health — API response times, Socket.io connections, Redis status, error rate
- View recent errors — failed payments, failed notifications, failed bid placements
- Manage admin accounts — create new admin, set permissions, deactivate

**Summary Table**

| Function                | Seller          | Buyer          | Admin        |
|-------------------------|-----------------|----------------|--------------|
| Create listings         | ✅              | ❌             | ✅ override  |
| Bid on auctions         | ❌              | ✅             | ❌           |
| Approve listings        | ❌              | ❌             | ✅           |
| Manage escrow           | View only       | Confirm receipt| Full control |
| Resolve disputes        | Respond only    | Open + respond | Full resolution |
| Platform config         | ❌              | ❌             | ✅           |
| Revenue reports         | Own earnings    | Own purchases  | All platform |
| User management         | ❌              | ❌             | Full control |
| Chat                    | Post-escrow     | Post-escrow    | Read access  |
| Notifications           | Receive         | Receive        | Send + receive |

---

## 2. Functionality Backlog (what’s left vs codebase)

This section is the **source of truth for “what’s left”** to implement from the spec above.

Legend:
- **✅ Implemented**: exists in repo (page and/or API) and is usable end-to-end.
- **🟨 Partial**: some pieces exist, but the workflow is incomplete or missing critical steps.
- **❌ Missing**: not found in current repo routes/APIs.

Notes:
- Frontend routes are under `frontend/src/app/**`.
- Backend routes are under `backend/src/modules/**`.
- Admin UI routes are under `frontend/src/app/admin/dashboard/**`.

---

## Seller

### Dashboard overview
- ✅ **Seller dashboard page**: `frontend/src/app/dashboard/seller/page.tsx`
- ✅ **Earnings this month / pending payouts / escrow balances**
  - Seller dashboard now presents counts, a finance section with earnings timeline, transactions, escrow records, and payout controls backed by `/seller/finance`.

### Listing management
- ✅ **Create listing (basic)**:
  - Public sell page: `frontend/src/app/sell/page.tsx`
  - Seller dashboard quick-create: `frontend/src/app/dashboard/seller/page.tsx`
  - API: `POST /api/v1/auctions` (`backend/src/modules/auctions/auctions.routes.ts`)
- ✅ **Multi-step listing flow (category → details → photos → pricing → pay listing fee)**
  - The dashboard wizard now walks through category, details, photos, pricing, and a payment summary step that highlights the MK650 listing fee; submitting hits `/auctions/:id/submit` so the backend can shift drafts into pending review.
- ✅ **Draft listings** (create draft, edit draft, delete draft)
  - Dashboard wizard now saves drafts, loads them for editing, deletes stale drafts, and exposes submit/delete controls backed by new PATCH/DELETE/submit endpoints.
- 🟨 **Listing statuses grouped view** (draft/pending/approved/active/ended/completed/cancelled)
  - Seller dashboard now renders a chip strip that lists every status with live counts and filters the table when a chip is clicked, so the grouped view is surfaced even though dedicated export or sub-filters per group are not implemented yet.
- 🟨 **Relist item** (expired / reserve not met)
  - New `/relist` endpoint and dashboard button create a fresh draft from expired/cancelled/reserve-not-met auctions; writing a richer relist experience (pre-edit, custom durations) is still outstanding.
- 🟨 **Bid insights per listing** (bid count exists; highest bidder anonymised “country only” missing)
  - Bid alias exists (`Bidder-XXXXXX`), but location-based anonymisation is not implemented.

### Auction controls
- ✅ **Pricing inputs in listing create** (starting/reserve/buy-it-now/min increment/duration via end time)
- ✅ **Seller cancel active auction with penalty rules**
  - Sellers still cannot cancel once bids exist; admin intervention is required and each admin-triggered cancellation now writes a `cancellationPenalty` entry (bid count, reason, admin) inside the auction metadata for traceability.
- ✅ **Reserve-not-met decision window (48h)**
  - Action buttons call the `/reserve-decision` endpoint to accept the highest bid, relist, or cancel, and a scheduled checker now auto-accepts the highest bid or cancels the auction when the 48-hour decision window expires, with the same notifications and admin activity hooks.

### Financial (seller)
- ✅ **Earnings history / commission breakdown / escrow balances**
  - Seller dashboard now surfaces an earnings timeline plus transaction and escrow tables that show gross/net, fees, and commission details pulled from `/seller/finance`.
- ✅ **Request payout** (mobile money/bank)
  - Sellers can request payouts via the new form that calls `/seller/payouts/request`, optionally withdrawing the full available balance.
- ✅ **Payout history**
  - Payout request history is shown alongside transactions, surfacing amount/method/status and staying in sync with `requestSellerPayout` actions.

### Buyer communication (post-escrow)
- ✅ **Transaction chat unlock + handover coordination**
  - The buyer hub at `frontend/src/app/dashboard/buyer/handovers` now loads chat history, timeline steps, dispute entry, and contact cues once escrow releases.
- ✅ **Mark item “Ready for collection/delivery”**
  - Sellers can hit the new `/seller/handovers/:transactionId/ready` API (used by `/dashboard/seller/handovers`) to publish readiness notes, fire a system chat message, and trigger buyer/admin notifications.

### Disputes (seller)
- 🟨 **See disputes against listings**
  - Admin disputes exist; seller views/actions not found.
- ❌ **Submit evidence / respond / view outcome** (seller-side UI)

### Notifications (seller)
- 🟨 **Core notification events exist platform-wide**, but seller-specific inbox/preferences UX not confirmed.
- ✅ **Notification preferences UI** (email/SMS/push)

### Profile & settings (seller)
- ✅ **Profile editor (name/contact/location)**
- ✅ **Upload ID for verification**
- ✅ **Change password UI**
  - Seller dashboard now includes a password rotation form that calls `PATCH /seller/profile/password` (`frontend/src/app/dashboard/seller/page.tsx` and `backend/src/modules/seller/seller.controller.ts`).
- ❌ **Subscription plan UI** (view/upgrade + listing fee discounts)

---

## Buyer

### Dashboard overview
- ✅ **Buyer dashboard route**: `frontend/src/app/dashboard/buyer/page.tsx`
  - Provides active bids, watchlist, won auctions awaiting payment, and recent purchase history panels that pull from the new `/buyer/dashboard` API.

### Browsing & discovery
- ✅ **Browse auctions**: `frontend/src/app/auctions/page.tsx` (filters/search client-side)
- ✅ **Auction detail**: `frontend/src/app/auctions/[id]/page.tsx`
- 🟨 **Filters** (category/status exist; price range, location, ending soon, newly listed are not implemented as first-class controls)
- ✅ **Bid history anonymised**: API returns `bidderAlias` (`backend/src/modules/auctions/auctions.controller.ts`)
- 🟨 **Reserve met status in UI**
  - API exposes `reservePrice` and `currentPrice`, but UI indicator is not guaranteed everywhere.

### Watchlist
- ✅ **Watchlist UI**
  - Dashboard now surface the top watched auctions with current price and end time.
- ❌ **Ending-soon alerts** (1h, 15m) tied to watchlist
- ❌ **Quick-bid from watchlist**

### Bidding
- ✅ **Standard bid + proxy bid**: `POST /api/v1/auctions/:id/bids`
- 🟨 **Buy It Now**
  - Backend model supports `buyItNowPrice` and bids have `is_buy_it_now`, but no explicit UI/API flow confirmed.
- ✅ **Real-time bid updates**: Socket emits `bid:placed` (`backend/src/modules/auctions/auctions.controller.ts`)
- ✅ **Buyer-facing “winning/outbid” UX**
  - Dashboard now tags each active bid as winning or outbid.

### Winning & payment / escrow
- ✅ **Won auctions section**
  - Buyer dashboard lists auctions requiring payment so buyers can settle the escrow window.
- ✅ **Payment breakdown + PayChangu checkout**
  - Dashboard now surfaces gross/commission/net breakdown plus a `POST /buyer/auctions/:id/checkout` session that returns a PayChangu URL; the webhook (`/api/v1/paychangu/webhook`) verifies signatures, marks transactions completed, and releases escrow before the post-purchase flow can begin.
  - Background reminders (24h/4h) still fire via the escrow scheduler, and the new post-purchase grid highlights escrow releases, chat links, and confirmation actions while overdue payments trigger admin notifications.
- ✅ **72h payment window and reminders**
  - The scheduled payment-window checker enforces the 72-hour window, flips unpaid auctions/transactions into cancelled/disputed states, and notifies buyers, sellers, and admins as each stage fires.
- ✅ **Escrow status tracking UI**
  - `dashboard/buyer/handovers` now maps the escrow timeline, chat cues, contact links, and confirm-receipt action so buyers can see escrow status without guessing, and the dashboard includes a post-purchase grid that reiterates the same handover signals next to recent purchases.

### Post-purchase
- ✅ **Chat unlocked after escrow**
  - Buyer dashboard now surfaces chat/handover hints, `dashboard/buyer/handovers` maps escrow timeline steps, and the new post-purchase grid reiterates chat links + contact shortcuts once PayChangu releases the escrow.
- ✅ **Confirm receipt flow**
  - `POST /buyer/escrow/:id/confirm` plus buttons on the dashboard and handover hub appear when escrow flips to `released`, letting buyers stamp receipt and release funds without leaving the page.
- ✅ **Open dispute flow (within window)**
  - `POST /buyer/transactions/:id/dispute` plus the buyer handover UI let buyers file disputes within 48 hours of receipt confirmation; the backend marks the escrow as disputed and alerts the seller/admin teams.
- ✅ **Transaction history with status tracker**
  - Buyer settings now surface a timeline of every transaction (via `GET /buyer/transactions`) with escrow updates, status pills, and timeline snippets so buyers can follow the full lifecycle from checkout through release.

### Profile & settings (buyer)
- ✅ **Profile editor**
  - Buyer settings page now loads `/buyer/profile`, lets buyers update name, phone, delivery address, and saves the changes via `PATCH /buyer/profile`.
- ✅ **Change password UI**
  - Password form on the same page calls `PATCH /buyer/profile/password` and respects confirmations.
- ✅ **Notification preferences UI**
  - Notification toggles submit subscriber prefs through the buyer profile endpoint so saved preferences stay in sync.
- ✅ **Bid limits / account standing screens**
  - Buyer settings now make bid limit data (current cap + admin timeline) and the full warnings/suspensions/bans history visible so buyers can see their standing at a glance.

---

## Super Admin (Control Room)

### Dashboard overview
- ✅ **Operations dashboard**: `frontend/src/app/admin/dashboard/page.tsx`
- ✅ **Overview API**: `backend/src/modules/admin/admin.overview.routes.ts`
- ✅ **Live activity feed**: `backend/src/modules/admin/admin.activity.routes.ts` + UI feed on dashboard
- ✅ **Charts & metrics**: Recharts panels on dashboard

### Auction management
- ✅ **Auctions table + filters/search + drawer tools**: `frontend/src/app/admin/dashboard/auctions/page.tsx`
- ✅ **Approve/reject + reason**: admin auctions API/UI
- ✅ **Edit listing (incl images) / extend / cancel**: in auctions drawer
- ✅ **Flag/freeze bidding**: in auctions drawer; bidding checks `metadata.adminFreezeBidding`
- ✅ **Bid history**: admin UI loads bids; backend endpoint exists
- 🟨 **Override reserve decision (seller unresponsive in 48h)**
  - Not found as a dedicated admin action; needs explicit rule and audit event.

### User management
- ✅ **Users table + filters + moderation actions**: `frontend/src/app/admin/dashboard/users/page.tsx`
- ✅ **Verify / warn / suspend (duration+reason) / ban / unban / reset bid limit**
- 🟨 **Full user profile view** (auctions, bids, transactions, messages, disputes)
  - Current UI shows a summary; full cross-object profile page is not implemented.
- ❌ **Impersonate / view-as (read-only)**
- ❌ **Export users CSV**

### Financial & revenue
- ✅ **Finance UI** (revenue charts, transactions/escrow/payouts tables, export CSV, actions):
  - `frontend/src/app/admin/dashboard/escrow-payments/page.tsx`
- ✅ **Finance API**:
  - `backend/src/modules/admin/admin.finance.routes.ts`
  - Includes `/overview`, `/revenue`, `/transactions`, `/escrow`, `/payouts`, `/export`, plus refund/release/trigger actions.
- 🟨 **Manual actions realism**
  - Current `triggerPayout` is a simplified DB status update; integrate with real payout provider when ready.

### Dispute resolution centre
- ✅ **Disputes page exists**: `frontend/src/app/admin/dashboard/disputes/page.tsx`
- ✅ **Disputes API exists**: `backend/src/modules/admin/admin.disputes.routes.ts`
- ✅ **Full “case view”** (chat logs, attachments, timeline) + structured outcomes
  - The dispute drawer now loads a chronological timeline of payment/escrow/chat events (including PayChangu updates) plus the full message thread, so admins can follow every escrow milestone and conversation inside the case view.
- ✅ **Case control stack** — quick queue + actions from the main dashboard (`frontend/src/app/admin/dashboard/page.tsx`)
  - Open dispute cards now live on the dashboard with timeline snippets, timeline detail, and buttons that call the dispute rule/escalate/close APIs so admins can act without leaving the control room.

### Platform configuration
- ✅ **Config UI exists**: `frontend/src/app/admin/dashboard/config/page.tsx`
- ✅ **Config API exists**: `backend/src/modules/admin/admin.config.routes.ts`
- 🟨 **Per-plan commission + subscription-linked config**
  - Subscription models exist; ensure config maps to plans as per spec.

### Notifications & announcements
- ✅ **Notifications UI exists**: `frontend/src/app/admin/dashboard/notifications/page.tsx`
- ✅ **Notifications API exists**: `backend/src/modules/admin/admin.notifications.routes.ts`
- 🟨 **Automated trigger configuration**
- ✅ **Escrow lifecycle hooks**
  - The PayChangu webhook and `POST /seller/handovers/:transactionId/ready` now fire admin notifications plus `admin:activity` events so the operations feed surfaces trusted handover milestones.

### Analytics & reporting (advanced)
- ✅ **Overview + deep intelligence**: the analytics hub now includes the overview summary **and** data-rich cards for auction performance, category revenue, user growth, and leaderboards with CSV exports.
- ✅ **Endpoints implemented** (`/admin/analytics/{auctions,categories,users,leaderboards}`) — each controller returns structured data and supports `?format=csv` downloads while the UI maps the time series, funnel, breakdowns, and rankings.
- ✅ **Reserve decision automation metrics**
  - New `/admin/analytics/reserve-decisions` endpoint counts auto-accepted bids vs auto-cancelled listings, a dedicated card surfaces the totals, and the CSV export link lets auditors download the raw counts so operations can spot repeat penalties.

### System & audit log
- ✅ **System health UI**: `frontend/src/app/admin/dashboard/system/page.tsx`
- ✅ **Audit log UI**: `frontend/src/app/admin/dashboard/system/audit/page.tsx`
- ✅ **Errors API exists**: `backend/src/modules/admin/admin.errors.routes.ts` (ensure UI surfaces it)
- 🟨 **Recent errors UI** (if not already surfaced in System pages)
- ✅ **Database backup + restore**: new `/api/v1/admin/database/backup` and `/api/v1/admin/database/restore` endpoints stream `pg_dump` output and accept uploaded SQL dumps; header and sidebar shortcuts (`frontend/src/app/admin/dashboard/layout.tsx`) now expose download/restore icons plus tooltip text, and the sidebar user block holds the controls near the logged-in admin.
- ❌ **Manage admin accounts** (create/deactivate/permissions UI + API)

---

## Cross-cutting backlog (affects all roles)

- ❌ **Buyer-facing dashboards + post-purchase flows** (largest remaining surface area)
- 🟨 **SEO polish**: metadata exists for `/auctions`, `/auctions/[id]`, `/sell`, `/auth`, and `robots.ts`; add per-page metadata for remaining public pages as they’re added.
- 🟨 **Consistency**: migrate remaining admin pages to React Query (disputes, notifications, config, system) for unified caching/refetch patterns.
