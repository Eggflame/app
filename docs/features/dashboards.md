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

## Shared Components

| Component | Path | Usage |
|-----------|------|-------|
| `StatCard` | `components/shared/stat-card.tsx` | Stats row in dashboards |
| `EmptyState` | `components/shared/empty-state.tsx` | Empty sections |

## Loading States

Every admin and dashboard page has a `loading.tsx` skeleton. Admin list pages use `DataTableSkeleton`, detail pages use card-based skeletons, dashboards use stat card + content card skeletons.
