# Campaigns

Campaign lifecycle management with formal status transitions and automatic invoice generation.

## Status Lifecycle

Campaigns follow a strict state machine: `draft → confirmed → active → completed`. Transitions are enforced in application code — skipping steps or going backwards is not allowed.

```
draft → confirmed → active → completed
```

### Status Module

**File:** [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts)

Pure functions safe for client-side import (no DB or server dependencies):

- `canTransition(from, to)` — returns `true` if the transition is valid
- `getNextStatuses(current)` — returns array of valid next statuses
- `VALID_TRANSITIONS` — the full transition map

The `CampaignStatus` type is defined locally (not imported from Prisma) to avoid pulling the Prisma runtime into client bundles.

### Status Transitions in the UI

The edit campaign form (`features/campaigns/components/admin/campaigns/edit-campaign-form.tsx`) shows the current status as a badge with "Move to {next}" buttons for each valid transition. Each transition requires confirmation via `ConfirmDialog`.

Status is not part of the general update form — it can only be changed through the dedicated `adminTransitionCampaignStatusAction`.

## Auto-Invoice Orchestration

When an admin creates a campaign with a budget, brand, and creator, a Stripe invoice is automatically generated.

**File:** [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts)

### `maybeCreateCampaignInvoice(campaignId, opts?)`

Runs after `createCampaign()` in `adminCreateCampaignAction`. Validates four preconditions:

1. Campaign has a budget > 0
2. Campaign has a creator assigned
3. Brand has a `stripeCustomerId`
4. Creator has a `stripeAccountId`

If any fail, returns `{ invoice: null, reason }` — the campaign is still created, admin sees a toast with the reason. If all pass, creates a Stripe invoice (draft by default) and a DB record.

The `autoFinalize` option (exposed as a checkbox in the create form) controls whether the invoice is sent immediately or kept as a Stripe draft for admin review.

## Prisma Schema

```prisma
enum CampaignStatus {
  draft
  confirmed
  active
  completed
}

model Campaign {
  status CampaignStatus @default(draft)
  // ... other fields
}
```

## Key Files

| File | Purpose |
|------|---------|
| [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts) | Status state machine (client-safe) |
| [`features/campaigns/schema.ts`](../../src/features/campaigns/schema.ts) | Zod schemas for campaigns and deliverables |
| [`features/campaigns/actions.ts`](../../src/features/campaigns/actions.ts) | Server actions including `adminTransitionCampaignStatusAction` |
| [`features/campaigns/db.ts`](../../src/features/campaigns/db.ts) | DB queries including dashboard stat aggregations |
| [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts) | Auto-invoice orchestration |

## Campaign Detail Page

**Route:** `/admin/campaigns/[id]`

The detail page uses a tabbed layout with three tabs:

- **Overview** — Read-only summary showing brand, creator, dates, budget, status, brief, and deliverable stats (total/pending/approved counts). Rendered by `campaign-overview.tsx`.
- **Deliverables** — Table of deliverables with columns: Title, Status, Creator, Channel, Due Date, Amount, and a delete action. Includes an "Add Deliverable" dialog for creating new deliverables on the campaign. Rendered by `deliverables-table.tsx` and `add-deliverable-dialog.tsx`.
- **Edit** — The existing `EditCampaignForm` for updating campaign fields and transitioning status.

The page fetches campaign data with deliverables via `getAdminCampaignWithDeliverables(id)` which includes brand, creator, and deliverables (with their creator and channel relations).

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview, deliverables, and edit tabs |
