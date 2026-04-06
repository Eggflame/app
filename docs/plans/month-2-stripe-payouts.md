# Plan: Month 2 — Stripe Payout Handling & User Portals

> Source PRD: `docs/prd/month-2-stripe-payouts.md`

## Architectural decisions

Durable decisions that apply across all phases:

- **Stripe Connect type**: Express — Stripe handles onboarding UX and compliance
- **Payout granularity**: Per-campaign (not per-deliverable). Admin sets total payout amount per creator per campaign.
- **Source of truth**: Stripe. Local DB stores Stripe payout IDs and references, not authoritative amounts.
- **Payout trigger**: Manual — admin clicks "Release payout" button. No automatic scheduling.
- **Payout status flow**: Pending → Processing → Paid (with failed state for errors)
- **Webhook endpoint**: Hono route at `/api/webhooks/stripe` — signature verification, idempotent processing, structured logging
- **Webhook events**: `account.updated`, `payout.paid`, `payout.failed`, `payout.canceled`
- **Creator portal navigation**: Dashboard, My Campaigns, Payouts, Settings
- **Brand portal navigation**: Dashboard, My Campaigns, Settings
- **Connect account storage**: `stripeConnectAccountId` and `stripeConnectStatus` on Organization model
- **Note**: No actual payouts released until Month 3 when brand billing is live

---

## Phase 1: Stripe Connect Onboarding

**User stories**: US 1, 2, 3, 4

### What to build

Integrate Stripe Connect Express into the creator onboarding wizard as a non-blocking step. Creators can complete Stripe setup during onboarding or skip it. If skipped, a persistent reminder appears on the creator dashboard. Stripe Connect is also accessible from the creator's Settings page at any time. Store Connect account ID and status on the creator's Organization record.

### Acceptance criteria

- [ ] Creator onboarding wizard includes Stripe Connect Express step
- [ ] Creator can skip Stripe Connect and complete onboarding without it
- [ ] Stripe Connect redirects to Stripe's hosted onboarding page with correct return/refresh URLs
- [ ] Connect account ID and status are stored on the Organization record
- [ ] Dashboard shows reminder banner if Stripe Connect is incomplete
- [ ] Settings page allows completing or managing Stripe Connect at any time

---

## Phase 2: Payout Model & Admin Management

**User stories**: US 11, 12, 13, 14, 15, 18

### What to build

Create the payout data model and admin management views. A global payouts page under Finance in the sidebar shows all payouts across campaigns with filtering by status, campaign, and creator. Within each campaign detail page, a section shows payouts to assigned creators with status and a "Release payout" button. Admin can set the payout amount per creator per campaign and see each creator's Stripe Connect account status.

### Acceptance criteria

- [ ] Payout model exists with campaign reference, creator reference, amount, status, Stripe payout ID
- [ ] Global payouts page under Finance shows all payouts with filtering (status, campaign, creator)
- [ ] Campaign detail page shows payout section for assigned creators
- [ ] Admin can set payout amount per creator per campaign
- [ ] Admin can click "Release payout" to trigger a payout via Stripe
- [ ] Payout status displays correctly (Pending/Processing/Paid)
- [ ] Creator's Stripe Connect status is visible to admin (not started/pending/verified)

---

## Phase 3: Webhook Handling

**User stories**: US 22

### What to build

Stripe webhook endpoint at `/api/webhooks/stripe` that handles Connect and payout events. Signature verification ensures only authentic Stripe events are processed. Processing is idempotent — replayed events don't cause duplicate state changes. All webhook events are logged with structured logging.

### Acceptance criteria

- [ ] Webhook endpoint at `/api/webhooks/stripe` receives and processes events
- [ ] Stripe signature verification rejects unsigned/tampered requests
- [ ] `account.updated` events sync Connect account status on Organization
- [ ] `payout.paid`, `payout.failed`, `payout.canceled` events update payout status
- [ ] Processing is idempotent (replayed events are handled gracefully)
- [ ] All webhook events are logged with structured logging

---

## Phase 4: Payout Failure & Notifications

**User stories**: US 16, 17, 6, 7

### What to build

Handle payout failures with admin visibility and retry capability. When a payout fails, the admin sees the failed state in the payout views and can retry. Email notifications are sent to creators when payouts are initiated and completed, and to admins when payouts fail.

### Acceptance criteria

- [ ] Failed payouts show a failed state visible to admin in payout views
- [ ] Admin can retry a failed payout from the admin panel
- [ ] Creator receives email when a payout is initiated
- [ ] Creator receives email when a payout is completed
- [ ] Admin receives email when a payout fails
- [ ] Email templates are created in `src/emails/`

---

## Phase 5: Creator Portal

**User stories**: US 5, 8, 9, 10

### What to build

A self-service portal for creators with a balanced dashboard showing tasks (upcoming deliverables), earnings (payout summary), and campaign context. Creators can view their assigned campaigns with details (brand, dates, budget, brief) and deliverables within each campaign (type, deadline, status, instructions) — all read-only. A payouts list shows pending, processing, and completed payouts with amounts.

### Acceptance criteria

- [ ] Creator dashboard shows upcoming deliverables, payout summary, and campaign overview
- [ ] Creator can view assigned campaigns with full details (brand, dates, budget, brief)
- [ ] Creator can view deliverables within campaigns (type, deadline, status, instructions)
- [ ] Creator can view payouts list with status and amounts
- [ ] Stripe Connect setup prompt appears on dashboard if incomplete
- [ ] Creator sidebar navigation: Dashboard, My Campaigns, Payouts, Settings

---

## Phase 6: Brand Portal

**User stories**: US 19, 20, 21

### What to build

A minimal self-service portal for brands — intentionally a "status page" not a full dashboard. Brands can log in and see their campaigns with details, and view deliverables within campaigns with status and deadlines. Keep it clean and simple — avoid over-building since more functionality arrives in later months.

### Acceptance criteria

- [ ] Brand dashboard shows their campaigns in a clean, minimal layout
- [ ] Brand can view campaign details (dates, budget, brief)
- [ ] Brand can view deliverables within campaigns (type, deadline, status)
- [ ] Brand sidebar navigation: Dashboard, My Campaigns, Settings
- [ ] Portal feels intentionally minimal and not overwhelming
