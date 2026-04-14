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

The edit campaign form shows the current status as a badge with transition buttons. Non-activation transitions (e.g. active -> completed) use a generic `ConfirmDialog`. The draft -> active transition uses a dedicated `ActivateDialog` that shows a full campaign summary (brand, payment terms, line items, creators, totals) before confirming.

Status is not part of the general update form -- it can only be changed through the dedicated `adminTransitionCampaignStatusAction`.

### Activation Flow

When a campaign transitions from draft to active (either via the Activate button or the auto-activate toggle on creation), the system:

1. Validates all creator-linked line items reference Stripe-verified creators
2. Creates a Stripe invoice for the brand (single line item = total quote price)
3. Sets `days_until_due` from the brand's `paymentTerms` (default 30 days)
4. Includes the campaign `referenceId` in Stripe invoice metadata
5. Finalizes and sends the invoice via Stripe
6. Creates an `Invoice` record in the database
7. Creates pending `Payout` records for each creator-linked line item
8. Transitions the campaign to active status

If any step fails, the activation is aborted and no partial state persists. The `ActivateDialog` also prevents activation if there are no line items.

### Auto-Activate on Creation

The campaign create modal includes an "Auto-activate" toggle (disabled when no line items are added). When enabled, the campaign is created as draft, then immediately activated through the same flow above. If activation fails, the draft campaign is cleaned up.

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

The page fetches verified creators by checking Stripe account status for all creators with Stripe accounts, filtering to only those with `isDetailsSubmitted && canReceivePayouts`.

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview, line items, and edit tabs |
