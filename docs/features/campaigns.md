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

Campaigns follow a strict state machine: `draft -> active -> completed`, with `cancelled` reachable only from `active`. Transitions are enforced in application code -- skipping steps or going backwards is not allowed.

```
draft --(manual: activate)--> active --(auto: all delivered + paid)--> completed
                                 \
                                  \--(manual: cancel)--> cancelled
```

Only **two transitions are manual**: `draft -> active` (activation) and `active -> cancelled` (cancellation). `active -> completed` is **auto-derived, never a manual action** — `reconcileCampaign` flips it once every deliverable is `approved` and the brand invoice is `paid` (`isCampaignComplete`). `VALID_TRANSITIONS[active]` therefore lists only `cancelled`; `adminTransitionCampaignStatusAction` rejects any attempt to set `completed` directly.

Completion is now **decoupled from payout release**. Previously completion was a manual gate that release depended on; today release is gated independently on _deliverable approved + invoice paid_ (see [`payouts.md`](./payouts.md#payout-release)) and completion is just the rollup of those same facts across all line items. Activation, in turn, does **not** wait on payment — the invoice and pending payouts are created up front, and payment is what later unblocks release. See [`deliverables.md`](./deliverables.md) for the sign-off model and [`reconcile.ts`](../../src/features/campaigns/reconcile.ts) for the coordinator.

`completed` and `cancelled` are terminal. **Draft campaigns are deleted, not cancelled** — there is no invoice or payout to unwind, so `draft -> cancelled` is not a valid transition; the lifecycle's "Cancel campaign" button on a draft instead deletes the row via `adminDeleteCampaignAction` and redirects to the campaign list. Cancelling an **active** campaign keeps the row for audit and unwinds its billing — see **Cancellation Flow** below.

### Status Module

**File:** [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts)

Pure functions safe for client-side import (no DB or server dependencies):

- `canTransition(from, to)` -- returns `true` if the transition is valid
- `getNextStatuses(current)` -- returns array of valid next statuses
- `VALID_TRANSITIONS` -- the full transition map

The `CampaignStatus` type is defined locally (not imported from Prisma) to avoid pulling the Prisma runtime into client bundles.

### Status Transitions in the UI

The detail page surfaces exactly one recommended action at a time in a **"Next up" card** (`campaign-settlement/next-action-card.tsx`): Activate (draft), Retry invoice creation (activation succeeded but invoice creation failed), Finalize & send (Stripe draft invoice), Approve deliverables, Release payouts, Retry self-billed invoice, or a waiting/settled/cancelled summary. Error states always carry their fix inline. The `draft -> active` **Activate** and draft **Delete** actions live in this card; `active -> cancelled` **Cancel** is intentionally hidden behind a kebab menu in the header (`campaign-header-actions.tsx`). There is no "complete" button: completion is auto-derived once deliverables are signed off and the invoice is paid.

Status is not part of the general update form -- it can only be changed through the dedicated `adminTransitionCampaignStatusAction`.

### Activation Flow

When a campaign transitions from draft to active (either via the Activate button or the auto-activate toggle on creation), the system:

1. Requires at least one creator line item — activation fails otherwise
2. Validates all creator line items reference Stripe-verified creators
3. Creates a Stripe invoice for the brand for `sum(lineItems.amount) + platformFeeAmount`
4. Sets `days_until_due` from the brand's `paymentTerms` (default 30 days)
5. Includes the campaign `referenceId` in Stripe invoice metadata
6. Finalizes and sends the invoice via Stripe **only when the brand has `autoFinalizeInvoices` enabled**; otherwise the invoice is left as a Stripe draft (`draftOnly`)
7. Creates an `Invoice` record in the database
8. Creates pending `Payout` records for each creator line item
9. Transitions the campaign to active status

If any step fails, the activation is aborted and no partial state persists. The `ActivateDialog` also prevents activation when no creator line items exist.

When the invoice is left as a draft, Stripe reports `amount_due: 0` until it is finalized, so the UI displays the computed campaign total (line items + platform fee) instead. The "Next up" card then offers **Finalize & send** (`adminFinalizeInvoiceAction`) to finalize the draft and email it to the brand, after which it shows a waiting state until the invoice is `paid`. The money strip links to the invoice in the Stripe dashboard (works for drafts).

### Cancellation Flow

`cancelCampaign` (`features/campaigns/cancel.ts`) unwinds an active campaign's billing side effects before flipping status to `cancelled` (drafts are deleted instead, never reaching this path):

1. Refuses up front if the brand invoice is already `paid` (needs a Stripe refund first) or if any payout has a Stripe transfer (needs a transfer reversal first). Per the lifecycle these only occur on `completed` campaigns, which cannot be cancelled, so the payout guard is defensive.
2. For each brand invoice: deletes it on Stripe if still a draft (drafts cannot be voided), or voids it if `open`/`uncollectible`. Already-`void`/null invoices are skipped.
3. Deletes the seeded (not-yet-transferred) `Payout` rows for the campaign.
4. Atomically flips the campaign to `cancelled` (guarded by current status to avoid concurrent double-cancel).

The unwind is retry-safe: a partial failure leaves the invoice in a state the next run skips or re-handles idempotently. The cancellation branch lives in `adminTransitionCampaignStatusAction` alongside activation.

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

**File:** [`features/campaigns/activate.ts`](../../src/features/campaigns/activate.ts)

### `activateCampaign(campaignId, opts)`

Options: `{ autoFinalize: boolean; dueDate: Date }`

Validates preconditions:

1. Campaign has line items with total > 0
2. Brand has a `stripeCustomerId`
3. All creator-linked line items reference Stripe-verified creators (`isDetailsSubmitted && canReceivePayouts`)

Creates a Stripe invoice (with `referenceId` metadata if present) and pending payout records for each line item, then flips the campaign from `draft → active`. The `autoFinalize` option controls whether the invoice is finalized and sent or kept as a Stripe draft. Returns a tagged result `{ kind: "activated" | "failed" }` — user-fixable precondition failures surface as `failed`; mid-flow infrastructure failures throw and are safe to retry thanks to the Stripe idempotency key `campaign-${id}-activation-invoice`.

## Key Files

| File | Purpose |
|------|---------|
| [`features/campaigns/status.ts`](../../src/features/campaigns/status.ts) | Status state machine (client-safe) |
| [`features/campaigns/schemas/`](../../src/features/campaigns/schemas/) | Zod schemas for campaigns and line items |
| [`features/campaigns/actions/admin-campaign.ts`](../../src/features/campaigns/actions/admin-campaign.ts) | Campaign CRUD + status transition actions |
| [`features/campaigns/cancel.ts`](../../src/features/campaigns/cancel.ts) | Cancellation unwind: void/delete invoice + drop pending payouts |
| [`features/campaigns/actions/admin-line-item.ts`](../../src/features/campaigns/actions/admin-line-item.ts) | Line item CRUD actions (draft-only) |
| [`features/campaigns/db.ts`](../../src/features/campaigns/db.ts) | DB queries including line item CRUD and dashboard stats |
| [`features/campaigns/components/admin/campaign-line-items-table.tsx`](../../src/features/campaigns/components/admin/campaign-line-items-table.tsx) | Editable line items table (create + draft edit) |
| [`features/campaigns/components/admin/campaign-settlement/`](../../src/features/campaigns/components/admin/campaign-settlement/) | Settlement view: money strip, next-action card, settlement table, activity |
| [`features/campaigns/activate.ts`](../../src/features/campaigns/activate.ts) | Invoice and payout creation orchestration |

## Campaign Detail Page

**Route:** `/admin/campaigns/[id]`

Draft campaigns render the `EditCampaignForm` (same section layout as the create page) below a "Next up" card carrying Activate and Delete draft.

Non-draft campaigns stay editable in two narrow ways: the title has a rename popover (`inline-edit-popover.tsx`, a shared pencil-trigger editor also used for deliverable briefs) and every campaign has an inline-editable internal notes section (`campaign-notes.tsx`, persisted on `Campaign.internalNotes`, admin-only). Both go through `adminUpdateCampaignAction`, which only locks invoice-affecting fields (line items, platform fee, reference ID) once a campaign leaves draft — name, brief, and internal notes remain writable.

Activated campaigns render a single-column settlement view (`features/campaigns/components/admin/campaign-settlement/`):

- **Money strip** (`money-strip.tsx`) — Money in (invoice total + status + a single "Stripe invoice" link to the Stripe dashboard; the customer-facing hosted invoice URL is deliberately not linked), Money out (released / total, settled count), Our share (platform fee), plus a segmented lifecycle bar: eight separate segments, one per step (activated, invoice created, finalized & sent, paid, deliverables approved, payouts released, self-billed issued, completed), each filling green when its step completes (fractionally for the per-creator steps) with a tooltip naming the step. Steps are orderless — any step can complete before or after any other (e.g. deliverables can be approved before the invoice is even sent) — so all eight are sorted by progress (most-complete first) before rendering, keeping completed segments grouped at the front of the bar instead of leaving gaps between them.
- **Next up card** (`next-action-card.tsx`) — the single recommended action, see above.
- **Settlement table** (`settlement-table.tsx`) — one row per line item with creator, deliverable brief (inline-editable until approved via `adminEditDeliverableBriefAction`), an Approved → Released → Self-billed stepper, the payout amount, and the row's action (Approve / Release / Undo / Retry). Rows expand to show payout mode, creator-currency amount (hidden when the creator currency matches the campaign currency — compare case-insensitively, Stripe returns lowercase codes), a transfer id linking to the Stripe dashboard, and the self-billed invoice link. Creator names link to the creator's admin detail page (organization id keys the route), and the brand name in the header links to the brand's page. Checkbox selection drives bulk approve/release via a floating action bar; when the selection contains nothing approvable or releasable, the bar says so instead of rendering empty.
- **Activity log** (`activity-log.tsx`) — feed derived from persisted timestamps in `activity.ts` (no event table): campaign created/activated/completed, invoice created/paid, deliverable approvals (deliverable `updatedAt` — safe because briefs lock once approved), transfers, and self-billed issuance. Shows the latest 5 with a "Show all" toggle.

**Mutation model.** `adminActionClient` (in `src/lib/safe-action.ts`) calls `revalidatePath("/admin", "layout")` after every successful admin action, so the fresh RSC payload rides back on the same round trip as the action response — individual actions do not call `revalidatePath` themselves, and there is no client-side `router.refresh()` follow-up (the old `useRefreshTransition` hook is gone). On top of that, mutations whose optimistic value depends on the input (rename via `campaign-header.tsx`, internal notes, brief edits, bulk approve) use `useOptimisticAction` so the UI flips instantly and reconciles when revalidation lands; everything else uses plain `useAction`, whose `isPending` already covers the revalidation transition in next-safe-action v8. Money-moving actions (release payout, finalize invoice, activate, cancel, retries) stay non-optimistic with pending spinners — a Stripe transfer must not be shown as done before it is confirmed.

The bulk approve and bulk release actions are instantiated once in `bulk-settlement-provider.tsx`, mounted around the next-up card and settlement table on the campaign detail page. Both triggers (the card's "Approve all" / "Release" CTAs and the action bar) call `confirmApprove` / `confirmRelease` from `useBulkSettlement()` and share the same pending state and the same optimistic approving-ids set, so rows flip to approved regardless of where the bulk approve started. The provider also renders the single shared `ConfirmDialog`: each confirm call snapshots the affected ids and the dialog copy at open time (the dialog is modal, so the selection cannot change underneath it), and an optional `onConfirmed` callback lets the settlement table clear its selection after the action fires. Confirm-dialog copy and the shared result toasts live in `bulk-settlement.ts`.

Verified-creator filtering for every picker (campaign create page, detail-page Add Line Item dialog, entity-modal provider) goes through `verifiedCreatorsOnly` in `features/eligibility/eligibility.ts`, which reads the denormalized `Creator.stripeVerified` column. That column is the cached projection of `deriveStripeVerified(getStripeAccountStatus(...))` and is kept current by the Connect `account.updated` webhook — so pickers no longer pay an N+1 live Stripe round-trip per render. The release flow still re-checks live Stripe status as belt-and-suspenders before any transfer (see `releasePayout`).

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/campaigns` | Admin | List all campaigns |
| `/admin/campaigns/[id]` | Admin | Campaign detail with overview, line items, and edit tabs |
