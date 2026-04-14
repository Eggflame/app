# Campaigns

Campaign lifecycle management with formal status transitions and line-item-based invoicing.

## Data Model

Campaigns have a brand, a status, and a set of line items. Each line item has a description, an amount (in EUR cents), and an optional creator link. Line items without a creator represent internal revenue/fee. The total quote price is derived from the sum of all line items.

### Key Fields

- **Campaign**: `name`, `brief`, `referenceId` (optional, for brand PO matching), `status`, `brandId`
- **CampaignLineItem**: `description`, `amount` (cents EUR), `campaignId`, `creatorId` (optional)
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
| [`features/campaigns/schemas/`](../../src/features/campaigns/schemas/) | Zod schemas for campaigns |
| [`features/campaigns/actions/`](../../src/features/campaigns/actions/) | Server actions including `adminTransitionCampaignStatusAction` |
| [`features/campaigns/db.ts`](../../src/features/campaigns/db.ts) | DB queries including dashboard stat aggregations |
| [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts) | Invoice and payout creation orchestration |

## Campaign Detail Page

**Route:** `/admin/campaigns/[id]`

The detail page uses a tabbed layout with two tabs:

- **Overview** -- Read-only summary showing brand, status, reference ID, and brief. Rendered by `campaign-overview.tsx`.
- **Edit** -- The `EditCampaignForm` for updating campaign fields (name, brief, reference ID) and transitioning status.

The page fetches campaign data via `getAdminCampaignWithRelations(id)` which includes brand and line items (with their creator relations).

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview and edit tabs |
