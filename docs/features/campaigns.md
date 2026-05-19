# Campaigns

Campaign lifecycle management with formal status transitions and line-item-based invoicing.

## Data Model

Campaigns have a brand, a status, a currency, a single platform fee amount, and a set of creator line items. Each line item has a description, an amount in the campaign's currency, and a required creator link. The platform fee is stored as a single `platformFeeAmount` field on the campaign (not as a separate line item). The total invoiced amount is `sum(lineItems.amount) + platformFeeAmount`.

The campaign's `currency` is **snapshotted from `Brand.currency` at creation time** and never mutated thereafter. This guarantees historical campaigns remain readable even if the brand later changes its currency preference. Line items do not carry their own currency — they inherit from the campaign.

### Key Fields

- **Campaign**: `name`, `brief`, `referenceId` (optional, for brand PO matching), `status`, `brandId`, `currency` (ISO 4217, snapshot of `Brand.currency` at creation, default `"EUR"`), `platformFeeAmount` (cents in campaign currency — Eggflame platform fee, default 0)
- **CampaignLineItem**: `description`, `amount` (stored as cents in DB in the campaign's currency), `campaignId`, `creatorId` (required) — no `currency` field; inherits from `Campaign.currency`
- **Creator**: `currency` (ISO 4217, default `"EUR"`, populated from `account.defaults.currency` on Stripe Connect verification)
- **Payout**: `campaignId`, `lineItemId`, `stripeTransferId` (null until released)

## Status Lifecycle

Campaigns follow a strict state machine: `draft -> active -> completed`. Transitions are enforced in application code -- skipping steps or going backwards is not allowed.

```
draft -> active -> completed
```

### Status Module

**File:** [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts)

Pure functions safe for client-side import (no DB or server dependencies):

- `canTransition(from, to)` -- returns `true` if the transition is valid
- `getNextStatuses(current)` -- returns array of valid next statuses
- `VALID_TRANSITIONS` -- the full transition map

The `CampaignStatus` type is defined locally (not imported from Prisma) to avoid pulling the Prisma runtime into client bundles.

### Status Transitions in the UI

The edit campaign form shows the current status as a badge with transition buttons. Non-activation transitions (e.g. active -> completed) use a generic `ConfirmDialog`. The draft -> active transition uses a dedicated `ActivateDialog` that shows a full campaign summary (brand, payment terms, line items, creators, totals) before confirming.

Status is not part of the general update form -- it can only be changed through the dedicated `adminTransitionCampaignStatusAction`.

### Activation Flow

When a campaign transitions from draft to active (either via the Activate button or the auto-activate toggle on creation), the system:

1. Requires at least one creator line item — activation fails otherwise
2. Validates all creator line items reference Stripe-verified creators
3. Creates a Stripe invoice for the brand for `sum(lineItems.amount) + platformFeeAmount`
4. Sets `days_until_due` from the brand's `paymentTerms` (default 30 days)
5. Includes the campaign `referenceId` in Stripe invoice metadata
6. Finalizes and sends the invoice via Stripe
7. Creates an `Invoice` record in the database
8. Creates pending `Payout` records for each creator line item
9. Transitions the campaign to active status

If any step fails, the activation is aborted and no partial state persists. The `ActivateDialog` also prevents activation when no creator line items exist.

### Auto-Activate on Creation

The campaign create modal includes an "Auto-activate" toggle (disabled when no line items are added). When enabled, the campaign is created as draft, then immediately activated through the same flow above. If activation fails, the draft campaign is cleaned up.

## Editing Rules

Non-financial fields (name, brief) remain editable at all times. Financial fields (line items, quote reference ID) are editable only while the campaign is in draft status. This is enforced in both UI (disabled inputs) and server actions (draft status check before mutation).

## Line Items

### Creation & Management

Line items can optionally be added during campaign creation via a collapsible section in the create modal, or managed afterwards on the campaign detail page under the "Line Items" tab. Each line item has:

- **Description**: What the line item is for
- **Amount**: In the campaign's currency (converted to cents at the DB layer)
- **Creator** (required): Dropdown filtered to only Stripe-verified creators (details submitted + can receive payouts)

The creator dropdown fetches all creators with Stripe accounts, then filters in parallel by checking each account's verification status via `getStripeAccountStatus()`. Add/edit happens in a Dialog (not inline) for a less cramped UX.

### Platform Fee

The Eggflame platform fee is stored on the campaign itself as `platformFeeAmount` (cents, in the campaign's currency). It always exists (default 0) and cannot be deleted — it is rendered as a dedicated editable row beneath the line items table, not as a line item. Editing uses `adminUpdateCampaignFeeAction`, which is also draft-gated.

### Totals & Estimated Payouts

- **Line items total**: Sum of all line item amounts
- **Platform fee**: `Campaign.platformFeeAmount` (in campaign currency)
- **Total**: line items + platform fee — what the brand will be invoiced

Each creator line item also shows an **estimated payout** in the creator's currency. The estimate converts the line item amount from the campaign's currency to the creator's currency using ECB mid-market rates from frankfurter.app, persisted in the `FxRate` collection. Refresh is lazy: on the first FX lookup of the day for a given base currency, the rate map is re-fetched and upserted; subsequent lookups read from the DB row. If frankfurter is unreachable and there is no stored row, `convertCents` returns `null` and the UI hides the estimate (the brand is still invoiced in the campaign's currency). See [`src/lib/fx.ts`](../../src/lib/fx.ts). Frankfurter is dashboard-only — it never touches money paths. Stripe applies its own FX (typically mid-market + ~2%) at transfer time, so the actual payout may differ.

### Server Actions

Line item CRUD actions (`adminAddLineItemAction`, `adminUpdateLineItemAction`, `adminDeleteLineItemAction`) and `adminUpdateCampaignFeeAction` all call `requireDraftCampaign()` to enforce draft-only editing.

**File:** [`features/campaigns/actions/admin-line-item.ts`](../../src/features/campaigns/actions/admin-line-item.ts)

## Invoice & Payout Flow

When a campaign is activated, the system creates a Stripe invoice for the brand (single line item with total amount) and pending payout records for each creator-linked line item.

**File:** [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts)

### `maybeCreateCampaignInvoice(campaignId, opts?)`

Options: `{ autoFinalize?: boolean; dueDate?: Date }`

Validates preconditions:

1. Campaign has line items with total > 0
2. Brand has a `stripeCustomerId`
3. All creator-linked line items reference Stripe-verified creators (`isDetailsSubmitted && canReceivePayouts`)

Creates a Stripe invoice (with `referenceId` metadata if present) and payout records for each creator-linked line item. The `autoFinalize` option controls whether the invoice is finalized and sent or kept as a Stripe draft. The `dueDate` option sets the invoice due date (defaults to 30 days if omitted).

## Key Files

| File | Purpose |
|------|---------|
| [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts) | Status state machine (client-safe) |
| [`features/campaigns/schemas/`](../../src/features/campaigns/schemas/) | Zod schemas for campaigns and line items |
| [`features/campaigns/actions/admin-campaign.ts`](../../src/features/campaigns/actions/admin-campaign.ts) | Campaign CRUD + status transition actions |
| [`features/campaigns/actions/admin-line-item.ts`](../../src/features/campaigns/actions/admin-line-item.ts) | Line item CRUD actions (draft-only) |
| [`features/campaigns/db.ts`](../../src/features/campaigns/db.ts) | DB queries including line item CRUD and dashboard stats |
| [`features/campaigns/components/admin/line-items-card.tsx`](../../src/features/campaigns/components/admin/line-items-card.tsx) | Line items management UI |
| [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts) | Invoice and payout creation orchestration |

## Campaign Detail Page

**Route:** `/admin/campaigns/[id]`

The detail page uses a tabbed layout with three tabs:

- **Overview** -- Read-only summary showing brand, status, reference ID, quote total, platform fee, and brief. Rendered by `campaign-overview.tsx`.
- **Line Items** -- Add, edit, and remove line items (draft only). Shows total and platform fee. Rendered by `line-items-card.tsx`.
- **Edit** -- The `EditCampaignForm` for updating campaign fields (name, brief, reference ID) and transitioning status. Reference ID is disabled when campaign is not in draft.

Verified-creator filtering for every picker (campaign create page, detail-page Add Line Item dialog, entity-modal provider) goes through `verifiedCreatorsOnly` in `features/eligibility/eligibility.ts`, which reads the denormalized `Creator.stripeVerified` column. That column is the cached projection of `deriveStripeVerified(getStripeAccountStatus(...))` and is kept current by the Connect `account.updated` webhook — so pickers no longer pay an N+1 live Stripe round-trip per render. The release flow still re-checks live Stripe status as belt-and-suspenders before any transfer (see `releasePayoutCore`).

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview, line items, and edit tabs |
