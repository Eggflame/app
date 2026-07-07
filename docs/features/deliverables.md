# Deliverables

A deliverable is the **delivery sign-off** for one creator line item — the admin's confirmation that the creator did the work. It is deliberately thin: it carries a brief and a status, nothing else. Its sole job is to be one of the two independent gates on paying a creator (the other being _the brand has paid its invoice_). Separating the two means a campaign can be paid-but-not-delivered or delivered-but-not-paid without either state forcing the other.

For where this sits in the money flow, see [`billing-overview.md`](./billing-overview.md); for how it gates and triggers payouts, see [`payouts.md`](./payouts.md).

## Model

Strict **1-1 with `CampaignLineItem`** — `lineItemId` is `@unique` and `onDelete: Cascade`, so deleting a line item removes its deliverable and a line item can never have two.

| Field        | Purpose                                                          |
| ------------ | --------------------------------------------------------------- |
| `description` | Brief for the creator, seeded from the line item's description |
| `status`     | `DeliverableStatus` — `pending` (default) or `approved`         |
| `lineItemId` | The owning line item (`@unique`)                                |

`DeliverableStatus` lives in the Prisma schema and is mirrored as a pure const in [`features/deliverables/status.ts`](../../src/features/deliverables/status.ts) for client-safe imports — there is no separate "rejected" state; un-approval just returns to `pending`.

## Auto-creation

A line item always has exactly one deliverable. They are created together:

- **Campaign creation** — line items added on create get a nested `deliverable: { create }` (`createCampaign`).
- **Line items added later** — same nested create when editing a draft campaign (`updateCampaign`).
- **Activation safety net** — `ensureDeliverablesForCampaign` (idempotent create-if-missing) runs during `activateCampaign`, so any line item that somehow lacks one is backfilled before the campaign goes live.
- **Pre-existing data** — the one-off [`backfill-deliverables`](../../src/scripts/backfill-deliverables.ts) script seeds deliverables for line items created before this model existed (see [Migration](#migration)).

## Approval legality

The approve / un-approve / edit-brief rules are pure predicates in [`features/deliverables/status.ts`](../../src/features/deliverables/status.ts), enforced server-side by the actions in [`features/deliverables/actions/`](../../src/features/deliverables/actions/):

- **`canApprove`** — a deliverable can only be approved while its campaign is `active`.
- **`canUnapprove`** — un-approval is allowed only while **no payout transfer has fired** for the line item (`payoutTransferId === null`). Once money has moved, the sign-off freezes; reversing it would desync the released payout.
- **`canEditDescription`** — the brief is editable only while `pending`; an approved deliverable's brief is locked.

Status flips are **guarded atomic** `updateMany` calls (`approveDeliverable` / `unapproveDeliverable` match on the expected current status and return the row count). A count of `0` means the deliverable changed under us — the action surfaces a "refresh and try again" race error rather than silently no-op.

Multi-select "approve all" in the campaign settlement UI goes through `adminBulkApproveDeliverablesAction` — one server round-trip that loops server-side and returns `{ attempted, succeeded, failed }` (mirroring `adminBulkReleasePayoutsAction`, see [`payouts.md`](./payouts.md#admin-ui)), rather than the client firing `adminApproveDeliverableAction` once per selected row.

## How deliverables gate payouts and completion

Approval is one of the two gates the rest of the billing system reads:

- **Payout release** — `releasePayout` **defers** any payout whose deliverable is not `approved`; the pure UI mirror `releasablePayoutGate` shows the same "approve the deliverable first" reason. See [`payouts.md`](./payouts.md#payout-release).
- **Auto-completion** — `isCampaignComplete` ([`features/campaigns/status.ts`](../../src/features/campaigns/status.ts)) is true only when **every** deliverable is `approved` **and** the brand invoice is `paid`. A campaign with no deliverables never completes.

Both are driven by `reconcileCampaign` ([`features/campaigns/reconcile.ts`](../../src/features/campaigns/reconcile.ts)), the idempotent coordinator invoked on deliverable approval and on `invoice.paid`. It re-reads state on every call, so approval and payment can arrive in either order and converge to the same end state: ready auto-mode payouts release, and the campaign flips `active → completed` once both gates pass. See [`payouts.md`](./payouts.md#payout-mode) and [`campaigns.md`](./campaigns.md#status-lifecycle).

## Admin UI

The controls live **inline on each settlement-table row** in the campaign detail view ([`features/campaigns/components/admin/campaign-settlement/creator-row.tsx`](../../src/features/campaigns/components/admin/campaign-settlement/creator-row.tsx)), not on a separate page — sign-off happens in the same place the admin reads the payout:

- **Pipeline stepper** — Approved → Released → Self-billed dots, each with a tooltip explaining what unblocks it.
- **Brief** — the deliverable's `description`, with an inline **Edit** pencil popover shown only while `pending` (mirrors `canEditDescription`).
- **Approve** — opens a confirm dialog with **adaptive copy**: when the creator is auto-mode _and_ the invoice is already paid, it warns that approving transfers the payout immediately ("Release X's payout now?"); otherwise a lighter "Sign off X's deliverable?". This reflects that `reconcileCampaign` auto-releases the instant both gates hold.
- **Undo** — shown only while `approved` and **no transfer has fired** (mirrors `canUnapprove`); the row action derivation lives in `derive-row-action.ts`.

All three controls are gated client-side on `campaign.status === "active"` (the actions enforce the same legality server-side). Brief edits update optimistically via `useOptimisticAction`; approve and undo use plain `useAction` and derive the row's displayed status from `isPending`. Revalidation happens centrally in `adminActionClient`, so the fresh server state returns on the same round trip (see the mutation model note in [`campaigns.md`](./campaigns.md#campaign-detail-page)).

The campaign lifecycle stepper's sign-off step is labelled **"Deliverables approved"** with an _X of N creators_ count, decoupled from payment — it turns `current` as soon as there are deliverables to sign off (regardless of invoice state) and `done` once all are approved (`approvedStep` in [`build-steps.tsx`](../../src/features/campaigns/components/admin/campaign-lifecycle/build-steps.tsx)).

## Migration

[`pnpm script:backfill-deliverables`](../../src/scripts/backfill-deliverables.ts) creates one deliverable per deliverable-less line item, idempotently (skips line items that already have one). Status is keyed by campaign state via the pure `backfillDeliverableStatus` helper:

| Campaign state | Backfilled status | Why |
| -------------- | ----------------- | --- |
| `completed`    | `approved`        | Historical records stay self-consistent with the new gate |
| `active`       | `pending`         | Human-in-the-loop — no surprise payouts on deploy |
| `draft`        | `pending`         | Nothing to release yet |
| `cancelled`    | `pending`         | Unwound; never releases |

Supports `--dry-run` and logs created/skipped/failed counts.

## Key files

| File                                          | Purpose                                            |
| --------------------------------------------- | -------------------------------------------------- |
| [`features/deliverables/status.ts`](../../src/features/deliverables/status.ts) | Pure legality predicates + backfill status keying (client-safe) |
| [`features/deliverables/db.ts`](../../src/features/deliverables/db.ts)         | Auto-create safety net, guarded status flips, legality context |
| [`features/deliverables/actions/`](../../src/features/deliverables/actions/)   | Approve / un-approve / edit-brief / bulk-approve server actions |
| [`features/deliverables/components/admin/deliverable-block.tsx`](../../src/features/deliverables/components/admin/deliverable-block.tsx) | Inline card UI: status badge, brief editor, adaptive approve dialog, undo |
| [`features/campaigns/reconcile.ts`](../../src/features/campaigns/reconcile.ts) | Coordinator that turns approval into release + completion |
| [`src/scripts/backfill-deliverables.ts`](../../src/scripts/backfill-deliverables.ts) | One-off backfill for pre-existing line items |
