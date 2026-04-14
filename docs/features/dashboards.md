# Dashboards

Server-rendered creator dashboard using Next.js parallel routes at `/dashboard`.

## Architecture

The dashboard is a server component that fetches data in parallel via `Promise.all`, then passes it to presentational client components. It has a `loading.tsx` skeleton for instant feedback.

Auth checks happen via `requireCreator()` from `src/lib/auth-helpers.ts`.

## Creator Dashboard

**Page:** [`app/dashboard/@creator/page.tsx`](../../src/app/dashboard/@creator/page.tsx)

### Sections

1. **Stats Row** -- Total Earned (EUR), Pending Payouts, Active Campaigns
2. **Payout Summary** -- Total earned, pending amount, recent payout history
3. **Active Campaigns** -- Campaign cards with brand name and brief excerpt

### Data Sources

| Query | File | Purpose |
|-------|------|---------|
| `getCreatorDashboardStats(creatorId)` | `features/campaigns/db.ts` | Active campaign count (via line items) |
| `getCreatorPayoutSummary(creatorId)` | `features/payouts/db.ts` | Payout totals from enriched Stripe data |
| `getCampaignsByOrganization(creatorId)` | `features/campaigns/db.ts` | Campaigns linked through line items |

### Components

Located in `features/creators/components/dashboard/`:

- `creator-stats-row.tsx` -- 3 StatCards
- `payout-summary-card.tsx` -- Earnings overview + recent history
- `active-campaigns-card.tsx` -- Campaign cards

## Admin Dashboard

**Page:** [`app/admin/page.tsx`](../../src/app/admin/page.tsx)

Actionable overview with three linked stat cards:

- **Active Campaigns** -- Count of campaigns with `status: "active"`, links to `/admin/campaigns`
- **Unpaid Invoices** -- Count of invoices with Stripe status not `paid`/`void`, links to `/admin/invoices`
- **Pending Payouts** -- Count of payouts with no `stripeTransferId`, links to `/admin/payouts`

Unpaid invoices require Stripe enrichment (status lives in Stripe, not the local DB). Active campaigns and pending payouts are counted directly from the database.

The `StatCard` component supports an optional `href` prop to make the card a link.

## Admin List Bulk Actions

**Campaigns:** Bulk delete via action bar, restricted to draft campaigns only. Non-draft campaigns are skipped and reported. Server action: `adminBulkDeleteCampaignsAction`.

**Brands / Creators:** Bulk delete via action bar with eligibility checks. Organizations with active/completed campaigns, invoices, or payouts are skipped and reported. Server action: `adminBulkDeleteOrganizationsAction`.

**Invoices / Payouts:** Not bulk-deletable. Payouts support bulk release (existing).

## Shared Components

| Component | Path | Usage |
|-----------|------|-------|
| `StatCard` | `components/shared/stat-card.tsx` | Stats row in dashboards |
| `EmptyState` | `components/shared/empty-state.tsx` | Empty sections |

## Loading States

Every admin and dashboard page has a `loading.tsx` skeleton. Admin list pages use `DataTableSkeleton`, detail pages use card-based skeletons, dashboards use stat card + content card skeletons.
