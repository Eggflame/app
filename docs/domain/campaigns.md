# Campaigns

Decision-only notes. For the payout/invoice mechanics activation sets up, see [`./billing.md`](./billing.md).

## Status lifecycle

`draft -> active -> completed`, with `cancelled` reachable only from `active`.

Only two transitions are manual: `draft -> active` (activate) and `active -> cancelled` (cancel). `active -> completed` is never manual: `reconcileCampaign` auto-derives it once every deliverable is `approved` and the brand invoice is `paid`. `adminTransitionCampaignStatusAction` rejects any attempt to set `completed` directly, and `VALID_TRANSITIONS[active]` only lists `cancelled`.

`draft -> cancelled` is not a valid transition. A draft has no invoice or payout to unwind, so cancelling a draft just deletes the row (`adminDeleteCampaignAction`) instead of flipping status.

Completion is decoupled from payout release: release is gated independently on deliverable-approved + invoice-paid, and completion is just the rollup of those same two facts across every line item. Activation does not wait on payment either: the invoice and pending payouts are created up front, and payment is what later unblocks release.

## Currency snapshot

`Campaign.currency` is copied from `Brand.currency` at creation and never mutated afterward. This keeps historical campaigns readable if the brand later changes its currency preference. Line items carry no currency of their own; they inherit the campaign's.

## Editing rules

Financial fields (line items, platform fee, `referenceId`) lock the moment a campaign leaves draft. `name`, `brief`, and internal notes stay editable in every status. Enforced twice: disabled inputs in the UI, and a draft-status check inside the server actions (`requireDraftCampaign()` for line items/fee, an equivalent check in `adminUpdateCampaignAction` for `referenceId`).

## Activation (`activateCampaign`, `src/features/campaigns/activate.ts`)

Atomic: any failed step aborts activation with no partial state persisted.

Preconditions:
- At least one line item, with total > 0.
- Every creator-linked line item points at a Stripe-verified creator.

Idempotency: the Stripe invoice create call uses key `campaign-${id}-activation-invoice`, so retrying a failed activation reuses the same invoice instead of double-billing.

Result shape: precondition failures the user can fix (no line items, unverified creator) return a tagged `{ kind: "failed" }` result; mid-flow infrastructure failures (Stripe/network) throw instead, since those aren't user-actionable in the same way.

### Draft-invoice display gotcha

When the invoice is left as a Stripe draft (brand doesn't have `autoFinalizeInvoices`), Stripe reports `amount_due: 0` until finalization. The UI must show the computed campaign total (line items + platform fee) instead of trusting `amount_due` for draft invoices.

## Cancellation (`cancelCampaign`, `src/features/campaigns/cancel.ts`)

Only reachable from `active` (drafts are deleted, never cancelled here).

Refuses up front if the brand invoice is already `paid` (needs a refund first) or if any payout already has a Stripe transfer (needs a reversal first). By the lifecycle rules these conditions only arise on `completed` campaigns, which can't be cancelled anyway, so the payout guard is defensive rather than reachable in practice.

Unwind steps: Stripe draft invoices are deleted (drafts can't be voided); `open`/`uncollectible` invoices are voided instead. Pending (not-yet-transferred) `Payout` rows are deleted. The status flip to `cancelled` is an atomic update guarded by current status, preventing a concurrent double-cancel. The whole sequence is retry-safe: a partial failure leaves state the next run can skip or re-handle idempotently.

## Deliverable sign-off model

A deliverable is deliberately thin (brief + `pending`/`approved` status) because its only job is to be one of two *independent* gates on paying a creator, the other being the brand invoice being paid. Keeping sign-off and payment separate means paid-but-not-delivered and delivered-but-not-paid can both exist without either forcing the other.

Strict 1-1 with `CampaignLineItem` (`lineItemId` is `@unique`, `onDelete: Cascade`): a line item can never have zero or two deliverables once created.

There is no `rejected` state. Un-approving just returns status to `pending`. `canUnapprove` only permits this while no payout transfer has fired for the line item (`payoutTransferId === null`); once money has moved, sign-off freezes. The brief is editable only while `pending`.

Status flips (`approveDeliverable` / `unapproveDeliverable`) are guarded atomic `updateMany` calls matched on expected current status. A returned count of `0` means the row changed under us, so the action surfaces a race error rather than silently no-op.

### Publication facts

`publishedUrl` / `publishedAt` / `channelId` record where a deliverable went live. They are facts, deliberately orthogonal to sign-off: marking published never touches `status` and approving never touches them, so published-but-unapproved and approved-but-unpublished are both legitimate states. Nothing gates a payout on publication.

`channelId` is nullable only because deliverables predate the `Channel` model; the mark-published action refuses to run without one, so every new publication carries a channel. It is also what click attribution walks (click → link → deliverable → channel), which is why the channel lives on the deliverable rather than being re-derived from the creator. A channel already recorded on the deliverable wins over one picked in the action, so re-publishing a corrected URL can never silently re-attribute past clicks; `publishedAt` is equally sticky, set only on the first publication, so a late URL correction does not rewrite when the post went live.

Publication can be recorded while the campaign is `active` **or** `completed` (draft and cancelled are rejected): a campaign auto-completes as soon as its payouts release, which is routinely before anyone gets round to recording where the post went live, and without the late window that deliverable's clicks could never be attributed.

Accepted gap: deleting a creator channel nulls `channelId` on any deliverable published to it (the relation is optional, so Prisma applies `SetNull`, and channel edits delete dropped rows unguarded), silently breaking the attribution chain. Judged rare enough to live with rather than block channel edits or soft-delete channels.

### Backfill status keying

The one-off backfill script assigns status by campaign state, not a blanket default:

| Campaign state | Backfilled status | Why |
|---|---|---|
| `completed` | `approved` | Keeps historical records self-consistent with the new gate |
| everything else (`active`, `draft`, `cancelled`) | `pending` | No surprise payouts firing on deploy |

## Cross-reference

See [`./billing.md`](./billing.md) for what activation creates (the brand invoice and pending payouts) and how the release gates work.
