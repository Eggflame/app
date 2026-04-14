# Campaigns

Campaign lifecycle management with formal status transitions and line-item-based invoicing.

## Data Model

Campaigns have a brand, a status, and a set of line items. Each line item has a description, an amount in EUR, and an optional creator link. Line items without a creator represent internal revenue/fee. The total quote price is derived from the sum of all line items.

### Key Fields

- **Campaign**: `name`, `brief`, `referenceId` (optional, for brand PO matching), `status`, `brandId`
- **CampaignLineItem**: `description`, `amount` (stored as cents in DB, entered/displayed as EUR), `campaignId`, `creatorId` (optional)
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

The edit campaign form (`features/campaigns/components/admin/edit-campaign-form.tsx`) shows the current status as a badge with "Move to {next}" buttons for each valid transition. Each transition requires confirmation via `ConfirmDialog`.

Status is not part of the general update form -- it can only be changed through the dedicated `adminTransitionCampaignStatusAction`.

## Editing Rules

Non-financial fields (name, brief) remain editable at all times. Financial fields (line items, quote reference ID) are editable only while the campaign is in draft status. This is enforced in both UI (disabled inputs) and server actions (draft status check before mutation).

## Line Items

### Creation & Management

Line items can optionally be added during campaign creation via a collapsible section in the create modal, or managed afterwards on the campaign detail page under the "Line Items" tab. Each line item has:

- **Description**: What the line item is for
- **Amount**: In EUR (converted to cents at the DB layer)
- **Creator** (optional): Dropdown filtered to only Stripe-verified creators (details submitted + can receive payouts)

The creator dropdown fetches all creators with Stripe accounts, then filters in parallel by checking each account's verification status via `getStripeAccountStatus()`.

### Totals

- **Quote Total**: Sum of all line item amounts
- **Platform Fee**: Sum of line items without a creator assignment (implicit fee)

Both are displayed in the Overview tab and at the bottom of the Line Items card.

### Server Actions

Line item CRUD actions (`adminAddLineItemAction`, `adminUpdateLineItemAction`, `adminDeleteLineItemAction`) all call `requireDraftCampaign()` to enforce draft-only editing.

**File:** [`features/campaigns/actions/admin-line-item.ts`](../../src/features/campaigns/actions/admin-line-item.ts)

## Invoice & Payout Flow

When a campaign is activated, the system creates a Stripe invoice for the brand (single line item with total amount) and pending payout records for each creator-linked line item.

**File:** [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts)

### `maybeCreateCampaignInvoice(campaignId, opts?)`

Validates preconditions:

1. Campaign has line items with total > 0
2. Brand has a `stripeCustomerId`

Creates a Stripe invoice and payout records for each creator-linked line item. The `autoFinalize` option controls whether the invoice is sent immediately or kept as a Stripe draft.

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

The page fetches verified creators by checking Stripe account status for all creators with Stripe accounts, filtering to only those with `isDetailsSubmitted && canReceivePayouts`.

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview, line items, and edit tabs |
