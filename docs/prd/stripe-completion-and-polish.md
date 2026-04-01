# PRD: Stripe Completion, Dashboards & Polish

**Status:** Draft
**Date:** 2026-04-01

## Problem Statement

Months 2 and 3 of the product roadmap (Stripe Payouts and Stripe Billing) are partially implemented. The core Stripe plumbing works — invoices, payouts, Connect accounts, and customer billing are all functional. However, several gaps remain: invoices are created manually instead of automatically from campaigns, the admin payouts page is a stub, brand and creator dashboards are empty placeholders, campaigns lack a formal status lifecycle, and the overall UI lacks loading states, empty states, and confirmation dialogs. Additionally, there are no unit tests for critical financial business logic.

## Solution

Complete the remaining Month 2/3 features, build real dashboards for brands and creators, formalize campaign status management, and bring the entire UI up to a consistent polish level — while adding unit test coverage for the most critical business logic (invoice and payout calculations).

## User Stories

1. As an **admin**, I want invoices to be auto-generated when I create a campaign with a budget, brand, and creator, so that I don't have to manually create them separately.
2. As an **admin**, I want to choose whether auto-generated invoices are sent immediately or kept as drafts for my review, so that I maintain control over billing.
3. As an **admin**, I want a full payouts page with filtering, sorting, and summary stats, so that I can manage payouts efficiently.
4. As an **admin**, I want to bulk-release payouts for multiple paid invoices at once, so that I don't have to release them one by one.
5. As an **admin**, I want to export payout data as CSV, so that I can share it with accounting.
6. As an **admin**, I want to transition campaigns through formal statuses (Draft → Confirmed → Active → Completed), so that I can track campaign lifecycle.
7. As an **admin**, I want a confirmation dialog before releasing payouts, so that I don't accidentally release funds.
8. As a **brand**, I want to see my active campaigns with deliverable progress when I log in, so that I have an overview of my marketing activity.
9. As a **brand**, I want to see my recent invoices with quick-pay links on my dashboard, so that I can pay outstanding invoices quickly.
10. As a **brand**, I want to see upcoming deliverable deadlines and pending drafts, so that I know what needs my attention.
11. As a **brand**, I want to see stats (total spend, active campaigns, deliverables completed), so that I can track my engagement at a glance.
12. As a **creator**, I want to see my upcoming deliverables with deadlines when I log in, so that I know what's due soon.
13. As a **creator**, I want to see a payout summary (total earned, pending, recent history), so that I can track my earnings.
14. As a **creator**, I want to see my active campaigns with briefs and deliverable counts, so that I have context for my work.
15. As a **creator**, I want to see earnings stats over time, so that I can track my growth.
16. As a **user**, I want to see loading skeletons while pages load, so that the app feels responsive.
17. As a **user**, I want to see helpful empty states when there's no data, so that I understand what to do next.

## Implementation Decisions

### Modules

- **Campaign-Invoice Orchestration**: A single orchestration function `maybeCreateCampaignInvoice()` that is called after campaign creation. It validates preconditions (budget, brand Stripe customer, creator Stripe account) and creates a Stripe invoice — either as a draft or auto-finalized based on a configurable option. This hides all Stripe and fee logic behind one call.

- **Campaign Status Lifecycle**: A state machine module defining `draft → confirmed → active → completed` transitions with a guard function `canTransition(from, to)` and an action `transitionCampaignStatus()`. Status changes are forced through this module rather than free-form updates. The campaign schema gets a proper enum.

- **Admin Payouts Page**: Replaces the current stub with a full data table (using the existing data-table infrastructure), summary stat cards, a bulk-release action bar, and CSV export. The bulk release action uses `Promise.allSettled` for partial failure handling.

- **Brand Dashboard**: A server-rendered dashboard page with four sections: active campaigns list (with deliverable progress), recent invoices card (with pay links), deliverable overview (pending drafts, upcoming deadlines), and stats row. Uses new DB queries that aggregate deliverable counts per campaign to avoid N+1.

- **Creator Dashboard**: A server-rendered dashboard page with four sections: upcoming deliverables (sorted by deadline), payout summary (earned/pending/recent), active campaigns card, and stats row. Reuses enriched invoice data for payout calculations.

- **UI Polish Components** (cross-cutting): Three reusable shared components — `EmptyState`, `ConfirmDialog`, and `StatsCard` — plus `loading.tsx` skeletons for all new pages. These are retrofitted into existing pages as well (all tables get empty states, destructive actions get confirmation dialogs).

### Interfaces

- `maybeCreateCampaignInvoice(campaignId, opts?: { autoFinalize?: boolean })` — returns the created invoice or null if preconditions aren't met.
- `transitionCampaignStatus(campaignId, newStatus)` — validates transition is legal, throws if not.
- `canTransition(from: CampaignStatus, to: CampaignStatus): boolean` — pure guard function.
- `adminBulkReleasePayoutsAction({ invoiceIds: string[] })` — releases multiple payouts, returns success/failure per invoice.
- Existing `createStripeInvoice()` gains a `draftOnly` parameter to skip finalization.

### Architecture

- **Thin DB mapping pattern preserved**: No new financial data stored in MongoDB. Stripe remains the source of truth. New queries aggregate non-financial data (deliverable counts, campaign stats).
- **Single creator per campaign**: Simplifies the invoice model — campaign budget equals invoice amount. The Campaign model references one creator.
- **Configurable draft mode**: Auto-generated invoices default to Stripe draft state. Admin can toggle auto-finalize. This provides safety without blocking automation.
- **Campaign status as enum**: Replaces the free-form string status with a Prisma enum (`draft`, `confirmed`, `active`, `completed`). Transition rules are enforced in application code, not at the DB level.

### Data

- `CampaignStatus` enum added to Prisma schema: `draft`, `confirmed`, `active`, `completed`
- `Campaign.creatorId` field — verify it exists or add it (single creator per campaign)
- `bulkReleasePayoutsSchema` — Zod schema accepting `{ invoiceIds: string[] }`
- New DB queries: `getCampaignsWithDeliverableStats(brandId)`, `getRecentInvoicesByBrandId(brandId, limit)`

### Interactions

- **Campaign creation → auto invoice**: After `createCampaign()` succeeds, `maybeCreateCampaignInvoice()` runs. If it fails (missing Stripe accounts, no budget), the campaign is still created but no invoice is generated — admin is informed via a toast/notification.
- **Bulk payout release**: Admin selects rows in the payouts table → action bar appears → clicks "Release N payouts" → confirmation dialog → server action processes each with `Promise.allSettled` → results shown (X succeeded, Y failed with reasons).
- **Campaign status transitions**: Admin clicks status badge/button → dropdown shows valid next statuses → confirmation → `transitionCampaignStatus()` called → page refreshes.
- **Dashboard data loading**: All dashboard pages are server components that fetch data in parallel, then pass to presentational client components. Loading states use Next.js `loading.tsx` convention.

## Testing Decisions

- **Testing Philosophy**: Test business logic and state machines, not UI rendering. Focus on functions that handle money, status transitions, and validation.
- **Target Modules**:
  - `invoices/campaign-invoice.ts` — invoice creation precondition checks, fee rate assignment, draft vs finalize behavior
  - `invoices/actions.ts` — fee calculation (15% platform fee), payout eligibility checks (paid status, no existing transfer, creator has Stripe account), bulk release partial failure handling
  - `campaigns/status.ts` — all valid transitions succeed, all invalid transitions throw
- **Prior Art**: Playwright e2e tests exist in `tests/` (8 suites). Vitest is configured but has no unit tests yet. These will be the first unit tests in the codebase.

## Out of Scope

- **Moneybird integration** — accounting sync is deferred to a future PRD.
- **Multi-creator campaigns** — campaigns support a single creator for now. Multi-creator support (budget splitting, multiple invoices) is a future enhancement.
- **Stripe webhooks** — V1 continues using live polling on page load. Webhook-based real-time updates are a future improvement.
- **Month 4+ features** — content draft uploads, approval workflows, and email notifications are not part of this PRD.
- **Creator/brand self-service campaign creation** — campaigns are admin-created for now.

## Further Notes

- The 15% platform fee is hardcoded in `src/consts.ts` as `PLATFORM_FEE_PERCENT`. This PRD does not change it but the auto-invoice module should reference this constant.
- The existing `enrichInvoice()` / `enrichInvoices()` pattern (fetching live data from Stripe on page load) will be used by the new dashboard components. This may become a performance concern if a brand/creator has many invoices — consider pagination or caching in a follow-up.
- The `dub/` directory in the repo contains a separate codebase (link tracking) with its own Prisma schema. This PRD does not touch it.
