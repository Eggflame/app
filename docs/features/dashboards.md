# Dashboards

Server-rendered dashboards for brands and creators, using Next.js parallel routes at `/dashboard`.

## Architecture

Both dashboards are server components that fetch data in parallel via `Promise.all`, then pass it to presentational client components. Each has a `loading.tsx` skeleton for instant feedback.

Auth and approval checks happen via `requireBrand()` / `requireCreator()` from `src/lib/auth-helpers.ts`. Brands pending approval see a `PendingApprovalView` instead of the dashboard.

## Brand Dashboard

**Page:** [`app/dashboard/@brand/page.tsx`](../../src/app/dashboard/@brand/page.tsx)

### Sections

1. **Stats Row** — Active Campaigns, Total Spend (EUR), Deliverables Completed, Pending Invoices
2. **Active Campaigns** — Cards with campaign name, creator, deliverable progress bar (approved/total), status badge
3. **Recent Invoices** — Last 5 invoices with amount, status badge, "Pay" link (opens Stripe hosted URL) for unpaid ones
4. **Deliverable Overview** — Upcoming deadlines within next 14 days

### Data Sources

| Query | File | Purpose |
|-------|------|---------|
| `getCampaignsWithDeliverableStats(brandId)` | `features/campaigns/db.ts` | Active campaigns with deliverable counts |
| `getUpcomingDeliverablesByBrandId(brandId)` | `features/campaigns/db.ts` | Deliverables due within 14 days |
| `getBrandDashboardStats(brandId)` | `features/campaigns/db.ts` | Aggregate counts |
| `getInvoicesByBrandId(brandId)` + `enrichInvoices()` | `features/invoices/db.ts` | Live invoice data from Stripe |

`totalSpend` and `pendingInvoices` are computed server-side from enriched invoice data.

### Components

Located in `features/brands/components/dashboard/`:

- `brand-stats-row.tsx` — 4 StatCards
- `active-campaigns-card.tsx` — Campaign list with progress bars
- `recent-invoices-card.tsx` — Invoice list with pay links
- `deliverable-overview-card.tsx` — Deadline list

## Creator Dashboard

**Page:** [`app/dashboard/@creator/page.tsx`](../../src/app/dashboard/@creator/page.tsx)

### Sections

1. **Stats Row** — Total Earned (EUR), Pending Payouts, Active Campaigns, Deliverables Due This Month
2. **Upcoming Deliverables** — Sorted by deadline with title, campaign, amount, status badge
3. **Payout Summary** — Total earned, pending amount, recent payout history
4. **Active Campaigns** — Campaign cards with brand name, brief excerpt, deliverable count

### Data Sources

| Query | File | Purpose |
|-------|------|---------|
| `getUpcomingDeliverablesByCreatorId(creatorId)` | `features/campaigns/db.ts` | Deliverables due within 30 days |
| `getCreatorDashboardStats(creatorId)` | `features/campaigns/db.ts` | Aggregate counts |
| `getCreatorPayoutSummary(creatorId)` | `features/invoices/db.ts` | Payout totals from enriched Stripe data |
| `getCampaignsByOrganization(creatorId)` | `features/campaigns/db.ts` | Assigned campaigns |

### Components

Located in `features/creators/components/dashboard/`:

- `creator-stats-row.tsx` — 4 StatCards
- `upcoming-deliverables-card.tsx` — Deadline list
- `payout-summary-card.tsx` — Earnings overview + recent history
- `active-campaigns-card.tsx` — Campaign cards

## Shared Components

| Component | Path | Usage |
|-----------|------|-------|
| `StatCard` | `components/shared/stat-card.tsx` | Stats row in all dashboards |
| `EmptyState` | `components/shared/empty-state.tsx` | Empty sections |
| `ConfirmDialog` | `components/shared/confirm-dialog.tsx` | Destructive action confirmations |

## Loading States

Every admin and dashboard page has a `loading.tsx` skeleton. Admin list pages use `DataTableSkeleton`, detail pages use card-based skeletons, dashboards use stat card + content card skeletons.
