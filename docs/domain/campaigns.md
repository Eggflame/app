# Campaigns

Decision-only notes. For the payout/invoice mechanics activation sets up, see [`./billing.md`](./billing.md).

## Status lifecycle

`draft -> active -> completed`, with `cancelled` reachable only from `active`. `active -> draft` also exists, but only as the effect of voiding the brand invoice (see [Void-revert](#void-revert-void-revertts)); it is not offered as a status change of its own.

Only two transitions are manual: `draft -> active` (activate) and `active -> cancelled` (cancel). `active -> completed` is never manual: `reconcileCampaign` auto-derives it once every deliverable is `approved`, the brand invoice is `paid`, and every payout on the campaign has a Stripe transfer id. `adminTransitionCampaignStatusAction` rejects any attempt to set `completed` directly, and `VALID_TRANSITIONS[active]` only lists `cancelled`.

`draft -> cancelled` is not a valid transition. A draft has no invoice or payout to unwind, so cancelling a draft just deletes the row (`adminDeleteCampaignAction`) instead of flipping status.

Completion requires payout release: a campaign with everything else done still stays `active` while any payout, manual or auto, is unreleased. Activation does not wait on payment either: the invoice and pending payouts are created up front, and payment is what later unblocks release.

## Currency snapshot

`Campaign.currency` is copied from `Brand.currency` at creation and never mutated afterward. This keeps historical campaigns readable if the brand later changes its currency preference. Line items carry no currency of their own; they inherit the campaign's.

## Editing rules

Financial fields (line items, platform fee, `referenceId`) lock the moment a campaign leaves draft. `name`, `brief`, and internal notes stay editable in every status. Enforced twice: disabled inputs in the UI, and a draft-status check inside the server actions (`requireDraftCampaign()` for line items/fee, an equivalent check in `adminUpdateCampaignAction` for `referenceId`).

## Draft footer

The sticky footer on the draft campaign page follows the form's validity and dirtiness, not just dirtiness:

| State | Footer |
|---|---|
| Dirty (any validity) | "Save changes" (primary, disabled while invalid or submitting) + "Discard" |
| Clean and not activatable | "Save changes" (primary, disabled) + "Discard" (disabled) |
| Clean and activatable | "Activate campaign" (primary, with confirm dialog) + "Delete draft" (secondary, with confirm dialog) |

"Activatable" mirrors the precondition activation itself checks: invoice total above zero, plus a valid form. A clean draft that is not yet activatable (no line items, no platform fee) has nothing useful to submit or activate, so both footer buttons stay disabled rather than showing a dead-end "Activate campaign" button with an explanatory tooltip. "Delete draft" is available from both the footer and the header overflow menu, since a draft can be abandoned at any point while it is being filled in; both share the same confirm dialog and delete action (`DeleteDraftDialog`).
`brandId` follows the same draft-only rule: a draft can be moved to any other existing brand, but once a campaign has left draft its brand is locked, since it has already been invoiced to that brand. `updateCampaign` treats the incoming `brandId` as an editable field rather than a lookup scope: it looks the campaign up by id alone, and if the incoming brand differs from the stored one, it requires `status: "draft"` (`brand_locked` otherwise) and that the target brand exists (`brand_not_found` otherwise). Moving the brand does not touch `Campaign.currency` or line item amounts; see [Currency snapshot](#currency-snapshot) for why the currency deliberately does not follow the brand.

## Activation (`activateCampaign`, `src/features/campaigns/activate.ts`)

Atomic: any failed step aborts activation with no partial state persisted.

Preconditions:
- At least one line item, with total > 0.
- Every creator-linked line item points at a Stripe-verified creator.

Idempotency: the Stripe invoice create call uses key `campaign-${id}-activation-invoice-${n}`, where `n` is the number of invoice rows the campaign already has. Retrying a failed activation reuses the same invoice instead of double-billing, while re-activating after a void-revert (one row already on file) asks Stripe for a genuinely new invoice instead of replaying the voided one.

Result shape: precondition failures the user can fix (no line items, unverified creator) return a tagged `{ kind: "failed" }` result; mid-flow infrastructure failures (Stripe/network) throw instead, since those aren't user-actionable in the same way.

Activation always finalizes and sends the Stripe invoice as part of the same step; a campaign invoice is never left as a Stripe draft.

## Cancellation (`cancelCampaign`, `src/features/campaigns/cancel.ts`)

Only reachable from `active` (drafts are deleted, never cancelled here).

Refuses up front if the brand invoice is already `paid` (needs a refund first) or if any payout already has a Stripe transfer (needs a reversal first). By the lifecycle rules these conditions only arise on `completed` campaigns, which can't be cancelled anyway, so the payout guard is defensive rather than reachable in practice.

Unwind steps: `open`/`uncollectible` invoices are voided. Pending (not-yet-transferred) `Payout` rows are deleted. The status flip to `cancelled` is an atomic update guarded by current status, preventing a concurrent double-cancel. The whole sequence is retry-safe: a partial failure leaves state the next run can skip or re-handle idempotently.

## Void-revert (`voidRevertCampaign`, `src/features/campaigns/void-revert.ts`)

Voiding the brand invoice is how an active campaign is unlocked, which is what makes the edit lock message ("void the invoice to edit line items, fees, or reference ID") true.

One routine serves both entry points: the `invoice.voided` webhook (from Stripe itself or from our own void call) and the in-app void action on the campaign header and the invoice detail page. Both sync the invoice mirror from Stripe first, so the campaign is judged on what Stripe currently says, and only then revert.

Revert steps on an active campaign: pending (not-yet-transferred) `Payout` rows are deleted, then the status flips `active -> draft` through the same guarded atomic update cancellation uses. Re-activation seeds fresh payouts from the edited line items. Deliverables, approvals, published URLs and tracked links are untouched, so work already delivered survives a re-invoice.

The voided `Invoice` row is kept as history: it stays visible on the invoices list, is linked from the draft next-action card, and produces an "Invoice ... voided" activity event. That is why the campaign's invoice reads take the most recent row rather than the first, and why paid-invoice lookups filter on status instead of picking `invoices[0]`.

Refusal: if any payout already carries a `stripeTransferId`, the routine refuses rather than reverting. Unreachable in practice (a released payout implies a paid invoice, and Stripe will not void a paid invoice), so it is a guard against money moving under a stale page, not a normal path.

Idempotent by design, which is what makes webhook redelivery safe: a campaign that is not active is a no-op, and so is one that already has a live (non-void) invoice, which is the state after re-activation.

`VALID_TRANSITIONS[active]` deliberately still lists only `cancelled`. `active -> draft` is not something `adminTransitionCampaignStatusAction` can carry out, since it has no invoice to void, so listing the edge would let the generic action accept a change it cannot honour.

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

## Detail page layout

A non-draft campaign detail page is two columns. The left column is the work surface: a two-tab strip (`?tab=` in the URL, Deliverables by default) with Deliverables (brief, review, approve-all and tracked-link controls, count on the tab) and Payouts (per-creator amounts, single and bulk release, self-billing state, releasable count on the tab), then internal notes and the activity log stacked under it. The right column is a sticky rail: the lifecycle bar, the single next-action card, the invoice facts (reference ID when set, payment terms), a collapsed "Previous invoices" list when a voided invoice exists, and the money rows. Notes and activity are reference content, so they sit under the tabs rather than behind one, and activity shares the left column's width so each entry's label and timestamp stay close. There is no Settings tab. The header subtitle stays brand and creation date; a one-line run of unlabelled facts (currency, reference, terms, dates) was tried and read as noise, and activation and completion are already on the lifecycle bar. Draft campaigns keep the single-column form page: there is no settlement to review yet, so tabs and a rail would only add a click.

Cancelling lives in the header overflow menu as a destructive item, shown for active campaigns only, alongside the actions that are useful from anywhere (duplicate, view Stripe invoice, copy link, void invoice).

The lifecycle bar (`lifecycle-stages.ts`) derives Activated, Invoice sent, Invoice paid, Deliverables approved and Payouts released from campaign status, the invoice mirror and the settlement rows. Each stage is judged on its own fact, and the earliest unfinished one is marked current, so a campaign whose invoice is paid while deliverables are still pending reads correctly instead of stalling at the first gap. A paid invoice whose funds have not landed yet counts as Invoice paid done with Payouts released current. A cancelled campaign marks the stage it stopped at rather than showing the rest as pending.

## Cross-reference

See [`./billing.md`](./billing.md) for what activation creates (the brand invoice and pending payouts) and how the release gates work.
