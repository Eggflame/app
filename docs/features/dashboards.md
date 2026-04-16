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
3. **Campaign List** -- Table with campaign name, brand, payout amount (EUR), payout status, and settled amount in local currency for completed payouts

### Data Sources

| Query | File | Purpose |
|-------|------|---------|
| `getCreatorDashboardStats(creatorId)` | `features/campaigns/db.ts` | Active campaign count (via line items) |
| `getCreatorPayoutSummary(creatorId)` | `features/payouts/db.ts` | Payout totals from enriched Stripe data |
| `getCreatorCampaignsWithPayouts(creatorId)` | `features/campaigns/db.ts` | Campaigns with line items for payout mapping |
| `getPayoutsByCreatorId(creatorId)` | `features/payouts/db.ts` | Raw payouts enriched with Stripe transfer data |

### Components

Located in `features/creators/components/dashboard/`:

- `creator-stats-row.tsx` -- 3 StatCards
- `payout-summary-card.tsx` -- Earnings overview + recent history
- `campaign-list.tsx` -- Campaign table with payout data and local currency amounts
- `stripe-verification-banner.tsx` -- Persistent banner when Stripe account is not verified

### Stripe Verification Banner

Shown in the creator layout (`app/dashboard/@creator/layout.tsx`) when the creator's Stripe account is not fully verified. The banner triggers `createOnboardingLinkAction` which generates a Stripe Account Link and redirects the creator to complete onboarding.

## Creator Onboarding Flow

1. Creator receives magic link invitation email
2. Clicks link → lands on `/set-password` (mandatory before dashboard access)
3. Sets password → redirected to `/dashboard`
4. If Stripe account is not verified, a persistent banner prompts them to complete Stripe Connect onboarding
5. Clicking the banner generates a Stripe Account Link and redirects to Stripe's onboarding flow
6. After completing onboarding, the `account.updated` webhook updates verification status

## Creator Settings

**Page:** [`app/dashboard/@creator/settings/page.tsx`](../../src/app/dashboard/@creator/settings/page.tsx)

Two sections:

1. **Account** -- Change name, email, and password. Uses shared auth components (`features/auth/components/settings/`) and server actions (`updateAccountAction`, `changePasswordAction`) that work for any authenticated user.
2. **Stripe** -- Shows account verification status and a button to open the Stripe Express dashboard via `createDashboardLinkAction`.

## Admin Dashboard

**Page:** [`app/admin/page.tsx`](../../src/app/admin/page.tsx)

Actionable overview with four stat cards that link to pre-filtered list views:

- **Active Campaigns** -- Count of campaigns with `status: "active"`, links to `/admin/campaigns?status=active`
- **Unpaid Invoices** -- Count of invoices with Stripe status not `paid`/`void`, links to `/admin/invoices?status=draft,open`
- **Pending Payouts** -- Count of payouts with no `stripeTransferId`, links to `/admin/payouts?payoutStatus=pending`
- **Total Invoiced** -- Sum of all invoice amounts, links to `/admin/invoices` (unfiltered)

The "Needs Attention" card also links to pre-filtered views for unpaid invoices and pending payouts.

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
| `AccountSettingsCard` | `features/auth/components/settings/account-settings-card.tsx` | Name/email settings (any user) |
| `ChangePasswordCard` | `features/auth/components/settings/change-password-card.tsx` | Password change (any user) |

## Loading States

Every admin and dashboard page has a `loading.tsx` skeleton. Admin list pages use `DataTableSkeleton`, detail pages use card-based skeletons, dashboards use stat card + content card skeletons.
