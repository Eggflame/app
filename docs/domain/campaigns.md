# Campaigns

Decision-only notes. For the payout/invoice mechanics activation sets up, see [`./billing.md`](./billing.md).

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> draft: Create / Duplicate
    draft --> [*]: Delete draft
    draft --> active: Activate (finalizes Stripe invoice, seeds payouts)
    active --> draft: Void brand invoice (drops payouts that never reached Stripe, mints fresh draft invoice)
    active --> cancelled: Cancel (voids open invoice, drops payouts that never reached Stripe)
    active --> completed: Auto via reconcileCampaign (invoice paid + all deliverables approved + all payouts transferred)

    state "Non-draft campaigns (active, completed, cancelled)" as NonDraft {
        unarchived --> archived: Archive (locks all edits except internal notes; blocks payout release)
        archived --> unarchived: Unarchive
    }
```

`draft -> active -> completed`, with `cancelled` reachable only from `active`. `active -> draft` also exists, but only as the effect of voiding the brand invoice (see [Void-revert](#void-revert)); it is not offered as a status change of its own. Non-draft campaigns (`active`, `completed`, `cancelled`) can also be archived and unarchived (`Campaign.archivedAt`, `adminSetCampaignArchivedAction`).

Only two status transitions are manual: `draft -> active` (activate) and `active -> cancelled` (cancel). `active -> completed` is never manual: `reconcileCampaign` auto-derives it once every deliverable is `approved`, the brand invoice is `paid`, and every line item has a payout with a Stripe transfer id. A line item with no payout blocks completion. `adminTransitionCampaignStatusAction` rejects any attempt to set `completed` directly, and `VALID_TRANSITIONS[active]` only lists `cancelled`.

`draft -> cancelled` is not a valid transition. A draft has no invoice or payout to unwind, so abandoning a draft deletes the row (`adminDeleteCampaignAction`) instead of flipping status.

Completion requires payout release: a campaign with everything else done still stays `active` while any payout, manual or auto, is unreleased. Activation does not wait on payment either: the invoice is finalized and sent (it already exists as a Stripe draft, see [Draft invoice](#draft-invoice)) and pending payouts are seeded, both up front, and payment is what later unblocks release.

## Currency snapshot

`Campaign.currency` is copied from `Brand.currency` at creation and stays fixed afterward, with one exception: switching a draft's brand (see [Editing rules](#editing-rules)) re-snapshots it from the new brand. Outside of that switch, this keeps historical campaigns readable if the brand later changes its currency preference. Line items carry no currency of their own; they inherit the campaign's.

## Editing rules

- **In `draft`:** all fields (`brandId`, `name`, `referenceId`, payment terms, line items, platform fee percentage/amount, `brief`, the campaign destination, and internal notes) are editable.
- **Once a campaign leaves `draft` (`active` or `completed`, unarchived):** financial and billing fields (`brandId`, line items, platform fee, `referenceId`, payment terms) lock because the brand has been invoiced. `name`, `brief`, the campaign destination, and internal notes stay editable. The campaign destination never touches the invoice, so a save of it alone never calls Stripe. Saving a campaign with a destination mints the missing deliverable links (see [`./tracked-links.md`](./tracked-links.md#one-link-per-deliverable-minted-from-a-destination)). Enforced both in the UI and in the server actions (`requireDraftCampaign()`).
- **When `cancelled` or `archived` (`isCampaignLocked` in `src/features/campaigns/lock.ts`):** every campaign and deliverable mutation is locked except internal notes. Deliverable brief edits, approval/unapproval, publication, tracked-link changes, and every payout release (single, bulk, or automatic) are all rejected until the campaign is unarchived. The same lock stops invoice retry, manual transfer linking and cancellation. Reconciliation skips an archived campaign (no auto-release, no auto-completion). Unarchive, and Undo archive, run it, so an invoice paid while the campaign was archived releases its ready auto payouts and completes the campaign then (`#732`). A reconcile that throws is logged and leaves the campaign unarchived, and the next event reconciles it again. Void-revert leaves an archived campaign as is while the voided invoice row still syncs.

## Draft footer

The sticky footer on the draft campaign page follows the form's validity and dirtiness, not just dirtiness:

| State | Footer |
|---|---|
| Dirty (any validity) | "Save changes" (primary, disabled while invalid or submitting) + "Discard" |
| Clean and not activatable | "Save changes" (primary, disabled) + "Discard" (disabled) |
| Clean and activatable | "Activate campaign" (primary, with confirm dialog) + "Delete draft" (secondary, with confirm dialog) |

"Activatable" mirrors the preconditions activation itself checks: at least one creator line item, invoice total above zero, plus a valid form. A platform fee alone never makes a campaign activatable; a campaign exists to pay creators, so a fee-only draft stays a draft. A clean draft that is not yet activatable has nothing useful to submit or activate, so both footer buttons stay disabled and the footer status says what is missing, rather than showing a dead-end "Activate campaign" button with an explanatory tooltip. "Delete draft" is available from both the footer and the header overflow menu, since a draft can be abandoned at any point while it is being filled in; both share the same confirm dialog and delete action (`DeleteDraftDialog`).
`brandId` follows the same draft-only rule: a draft can be moved to any other existing brand, but once a campaign has left draft its brand is locked, since it has already been invoiced to that brand. `updateCampaign` treats the incoming `brandId` as an editable field rather than a lookup scope: it looks the campaign up by id alone, and if the incoming brand differs from the stored one, it requires `status: "draft"` (`brand_locked` otherwise) and that the target brand exists (`brand_not_found` otherwise). A brand with no Stripe customer is also refused, with the same message the create form shows (`BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE`). Otherwise the switch deletes the current Stripe draft invoice (tolerating one already deleted in the dashboard), removes the local draft `Invoice` row, re-snapshots `Campaign.currency` from the new brand (see [Currency snapshot](#currency-snapshot)), then creates and syncs a fresh draft for the new customer. A draft save rejects any incoming line item id that does not belong to the campaign (`line_item_not_in_campaign`) before any write, and scopes each line item update to the campaign. Line item amounts are untouched; only the currency label and the invoice they're billed on change.

## Draft invoice

The admins asked for this: a draft campaign has its Stripe draft invoice from the moment it is created. Keep it, even though a draft that lives only in the database would be simpler (decided on 2026-12-14).

A draft campaign and a Stripe draft invoice are the same fact (`ensureDraftInvoice` in `src/features/campaigns/draft-invoice.ts`). Creating a draft campaign (the create form, create-and-activate, duplicate) creates a Stripe draft invoice on the brand's Stripe customer. Every draft save that touches `name`, `referenceId`, line items, platform fee or `brandId` syncs the Stripe draft first and only then writes the campaign; if the Stripe call fails, the save fails and nothing about the campaign, line items or invoice row is persisted. A save touching only `brief` or internal notes does not call Stripe at all.

A save that names a line item of another campaign is refused before any Stripe call, so the Stripe draft never holds a total the campaign refused (`#1095`). `updateCampaign` checks it again when it writes.

A brand switch creates the new brand's Stripe draft first and only then deletes the old draft and its row, so a failed create leaves the campaign on its old brand with its old draft (`#910`). When the old draft's delete then fails, the save deletes the new draft again and fails, leaving the old draft and row as they were.

The draft holds exactly one invoice item at all times: amount equal to the campaign's invoice total (line items and platform fee, the same total activation bills), description the campaign name. A zero total is mirrored as a zero-amount item, so an empty draft still has a Stripe counterpart. `referenceId` is mirrored as the "Reference Number" custom field and the brand's VAT treatment as the invoice's default tax rates, both re-derived from current data on every sync (see [`./billing.md`](./billing.md) for the VAT derivation), so a brand billing-address change is picked up on the next save.

A campaign cannot be created, duplicated, or moved onto a brand with no Stripe customer: the create form blocks inline and points at the brand's billing settings, and the server actions reject it the same way.

Deleting a draft campaign deletes its Stripe draft invoice first (tolerating one already deleted in the dashboard), then the campaign's local `Invoice` rows, then the campaign. The delete takes the same save claim (`Campaign.invoiceWriteStartedAt`, see [Save claim](#activation-activatecampaign-srcfeaturescampaignsactivatets)) before it touches Stripe and holds it to the end. Without it, an activation could finalize and send the invoice after the delete's checks, and the delete would remove the campaign and the open invoice row while Stripe keeps the sent invoice (`#1054`). A delete that meets a fresh activation claim is refused with "This campaign is being activated. Try again in a moment." and touches nothing. An activation that meets a delete in flight is refused with the save message and finalizes nothing. The final campaign delete is also guarded on `status: draft`.

Legacy draft campaigns with no invoice row acquire one lazily the first time any of the above run for them (their next save, or activation); there is no backfill script.

## Activation (`activateCampaign`, `src/features/campaigns/activate.ts`)

Order: claim the campaign, verify creators, check the invoice is still a draft, sync and finalize the invoice, ensure deliverables, re-read the campaign, ensure payouts, then flip `draft -> active` with a guarded atomic update.

**Claim.** `Campaign.activationStartedAt` is the activation claim. Activation sets it with an `updateMany` guarded on `status: draft` and a claim that is unset, null or older than 10 minutes. A claim count of 0 means "Activation is already running". A failed or thrown activation clears its own claim (matched on the exact timestamp, so a newer claim by another request survives); the flip to `active` clears it too. A claim older than 10 minutes counts as abandoned, so a crashed request never locks the campaign for good. While a fresh claim exists, a draft save is refused with "This campaign is being activated. Try again in a moment.", and `updateCampaign` checks it again. Without that, a save could change line items or add an unverified creator after the invoice is finalized, and payouts would diverge from the bill.

**Save claim.** A check alone cannot keep a save off the Stripe draft: a save that passed it could still write new amounts after the activation synced the draft and before it finalized, and the brand would get a bill the stored line items do not have (`#1051`). Stripe has no conditional write, so the two must exclude each other. A draft save that syncs the Stripe draft first claims `Campaign.invoiceWriteStartedAt` with one `updateMany` guarded on `status: draft`, no fresh activation claim and no fresh save claim, holds it through the Stripe sync and the database write, and clears its own claim on every exit. Activation's claim is refused while a fresh save claim exists, with "This campaign is being saved. Try again in a moment.", and so is a second save. Whichever claims first wins; the other touches nothing. A save of only the brief or notes takes no claim. The same 10-minute rule frees a claim a crashed save left behind. Taking and clearing the claim leaves `updatedAt` as it is, because the edit form compares it with unsaved local drafts and a refused save changed nothing.

**Non-draft invoice.** Right before finalizing, activation reads the campaign's live invoice from Stripe, not from the mirror row, which webhooks can leave stale. If its status is not `draft` (finalized or paid in the dashboard, auto-paid at zero), activation refuses and never calls finalize. The admin must void it in Stripe or revert to a new draft. This also means a retry no longer reuses an invoice that a previous attempt finalized: the retry refuses, and the invoice has to be voided first.

The re-read is what payouts are built from: the current line items and currency, not the snapshot from the start of the request. A request that finds the campaign no longer a draft stops there and writes no payouts, so a stale tab can never seed payouts for a deleted line item or realign the currency of an active campaign's payouts.

One line item has at most one payout. Activation creates a payout only for line items that have none, and a partial unique index on `payout.lineItemId` refuses a second one, so two activations at once share the same payouts and the one that loses the flip reports "already activated". The index is partial (only payouts with a line item) because a deleted draft line item sets its payout's `lineItemId` to null, and a plain unique index allows only one null. Prisma's `@unique` cannot express a partial index, so the release task `src/release-tasks/0001-payout-line-item-index.ts` creates it on production and the devserver, and `pnpm script:create-payout-line-item-index` runs the same task for tests, the sandbox and previews; `prisma db push` leaves it in place.

Preconditions:
- At least one line item, with total > 0.
- Every creator-linked line item points at a Stripe-verified creator.

Idempotency: the due-date, finalize and send calls are keyed on the invoice row and the activation claim time, so each attempt sends its own due date under its own keys (see [Invoice retry](./billing.md#invoice-retry)). Draft creation itself carries no idempotency key (see the Draft invoice section above): a draft can legitimately be deleted and recreated within Stripe's 24h replay window, and a duplicate orphan draft from a partial failure is harmless and unbilled. Retrying a failed activation re-targets the same draft's finalize/send calls rather than creating a duplicate invoice, and re-activating after a void-revert finalizes the fresh draft that revert already minted.

**Create-and-activate rollback.** When activation fails right after create, the action reads the invoice's live Stripe status. A draft is deleted. An `open` invoice, finalized before a later step failed, is voided (key `invoice-<id>-create-and-activate-rollback-void`) and its mirror row removed, then the campaign is deleted, so no open invoice stays in Stripe. Any other status, or a failed void, is logged and leaves the invoice for an admin to resolve in Stripe.

Result shape: precondition failures the user can fix (no creator line item, unverified creator) return a tagged `{ kind: "failed" }` result; mid-flow infrastructure failures (Stripe/network) throw instead, since those aren't user-actionable in the same way.

Activation runs the draft sync once more (adopting a legacy draft with no invoice row if one still exists), then finalizes and sends the existing Stripe draft: same invoice id, no new invoice created. The local `Invoice` row moves `draft` to `open` in place. Due date is set from the brand's payment terms right before finalizing, since terms should count from when the brand is actually billed.

## Cancellation (`cancelCampaign`, `src/features/campaigns/cancel.ts`)

Only reachable from `active` (drafts are deleted, never cancelled here).

Refuses up front if the brand invoice is already `paid` (needs a refund first) or if any payout already has a Stripe transfer (needs a reversal first). Before it voids anything, it also looks up every payout that has `transferAttemptedAt` but no transfer id (`linkUnrecordedTransfers`, `src/features/payouts/unrecorded-transfers.ts`). A Transfer found on Stripe is linked to its payout and cancellation refuses with the same "already released" message. If a lookup fails, cancellation refuses with "Could not confirm whether a creator payout was already sent. Try again." Stripe is never asked to void in either case. The lookup matters on `active` campaigns after an early "Release anyway" whose answer was lost.

Unwind steps: `open`/`uncollectible` invoices are voided. `Payout` rows with no transfer id and no `transferAttemptedAt` are deleted. A payout with a recorded attempt stays (see the next section). The status flip to `cancelled` is an atomic update guarded by current status, preventing a concurrent double-cancel. The whole sequence is retry-safe: a partial failure leaves state the next run can skip or re-handle idempotently.

## Void-revert

Voiding the brand invoice (`voidRevertCampaign` in `src/features/campaigns/void-revert.ts`) is how an active campaign is unlocked, which is what makes the edit lock message ("void the invoice to edit line items, fees, or reference ID") true.

One routine serves both entry points: the `invoice.voided` webhook (from Stripe itself or from our own void call) and the in-app void action on the campaign header and the invoice detail page. Both sync the invoice mirror from Stripe first, so the campaign is judged on what Stripe currently says, and only then revert.

The in-app void action refuses before it calls Stripe when any payout on the campaign already has a transfer (an early "Release anyway"), because a Stripe void cannot be undone and the revert would then fail. It also refuses when a payout may hold a transfer that was never recorded: a payout with `transferAttemptedAt` and no transfer id. The action looks each one up on Stripe with `findTransferForPayout`, the same lookup the release retry uses (see [`./billing.md`](./billing.md#release-flow)). A Transfer found is linked through the shared recording path (`recordTransferOnPayout`) and the void is refused as "already released". A failed lookup refuses with "could not confirm", and an attempt with no Transfer on Stripe lets the void go on. Payout cleanup in both revert and cancellation deletes only rows with no transfer id and no `transferAttemptedAt`. A payout whose attempt left no Transfer therefore survives a void, and re-activation reuses it (`ensurePayoutRecords` seeds only line items without a payout), so its release retry looks the Transfer up again before it creates one. The `invoice.voided` webhook cannot refuse, so a revert that finds such a payout keeps it and logs at warn.

Revert steps on an active campaign: `Payout` rows that never carried a transfer or a transfer attempt are deleted, the status flips `active -> draft` through the same guarded atomic update cancellation uses, and a fresh Stripe draft invoice is minted for the campaign now back in draft (the voided `Invoice` row stays as history, it is not replaced). Re-activation seeds payouts for the edited line items that have none. Deliverables, approvals, published URLs and tracked links are untouched, so work already delivered survives a re-invoice.

The voided `Invoice` row is kept as history: it stays visible on the invoices list, is linked from the draft next-action card, and produces an "Invoice ... voided" activity event. That is why the campaign's invoice reads take the most recent row rather than the first, and why paid-invoice lookups filter on status instead of picking `invoices[0]`.

Refusal: if any payout already carries a `stripeTransferId`, the routine refuses rather than reverting. Unreachable in practice (a released payout implies a paid invoice, and Stripe will not void a paid invoice), so it is a guard against money moving under a stale page, not a normal path.

Idempotent by design, which is what makes webhook redelivery safe: a campaign that is not active is a no-op, and so is one that already has a live (non-void) invoice, which is the state after re-activation.

`VALID_TRANSITIONS[active]` deliberately still lists only `cancelled`. `active -> draft` is not something `adminTransitionCampaignStatusAction` can carry out, since it has no invoice to void, so listing the edge would let the generic action accept a change it cannot honour.

### Replacement invoice after an early release

Void-revert cannot run once a payout carries a transfer id, and the in-app void action refuses in that case. If such a campaign's invoice still ends up void or uncollectible in Stripe (voided in the dashboard, or marked uncollectible), it stays `active` and the next-action card offers "Issue replacement invoice" instead of "Open in Stripe" alone. The action is available while the campaign is not archived and its latest invoice is dead; it keeps the campaign `active` and adds a new invoice, so the lifecycle diagram has no new edge. Locked (cancelled or archived) campaigns and campaigns with a live invoice refuse it. Payment of the replacement completes the campaign through `reconcileCampaign`. The mechanics are in [`./billing.md`](./billing.md#replacement-invoice).

## Deliverable sign-off model

A deliverable is deliberately thin (brief + `pending`/`approved` status) because its only job is to be one of two *independent* gates on paying a creator, the other being the brand invoice being paid. Keeping sign-off and payment separate means paid-but-not-delivered and delivered-but-not-paid can both exist without either forcing the other.

Strict 1-1 with `CampaignLineItem` (`lineItemId` is `@unique`, `onDelete: Cascade`): a line item can never have zero or two deliverables once created.

There is no `rejected` state. Un-approving just returns status to `pending`. `canUnapprove` only permits this while no payout transfer was attempted for the line item (no `transferAttemptedAt` and no transfer id); once money may have moved, sign-off freezes. A release claim (`releaseClaimedAt`) freezes it too, see [`./billing.md`](./billing.md). The brief is editable only while `pending`.

Status flips (`approveDeliverable` / `unapproveDeliverable`) are guarded atomic `updateMany` calls matched on expected current status. A returned count of `0` means the row changed under us, so the action surfaces a race error rather than silently no-op.

### Publication facts

`publishedUrl` / `publishedAt` / `channelId` record where a deliverable went live. They are facts, deliberately orthogonal to sign-off: marking published never touches `status` and approving never touches them, so published-but-unapproved and approved-but-unpublished are both legitimate states. Nothing gates a payout on publication.

`channelId` is nullable only because deliverables predate the `Channel` model; the mark-published action refuses to run without one, so every new publication carries a channel. It is also what click attribution walks (click → link → deliverable → channel), which is why the channel lives on the deliverable rather than being re-derived from the creator. A channel already recorded on the deliverable wins over one picked in the action, so re-publishing a corrected URL can never silently re-attribute past clicks; `publishedAt` is equally sticky, set only on the first publication, so a late URL correction does not rewrite when the post went live.

Publication can be recorded while the campaign is `active` **or** `completed` (draft and cancelled are rejected): a campaign auto-completes as soon as its payouts release, which is routinely before anyone gets round to recording where the post went live, and without the late window that deliverable's clicks could never be attributed.

Accepted gap: deleting a creator channel nulls `channelId` on any deliverable published to it (the relation is optional, so Prisma applies `SetNull`, and channel edits delete dropped rows unguarded), silently breaking the attribution chain. Judged rare enough to live with rather than block channel edits or soft-delete channels.

## Detail page layout

A non-draft campaign detail page is two columns. The left column is the work surface: a two-tab strip (`?tab=` in the URL, Deliverables by default) with Deliverables (brief, review, approve-all and tracked-link controls, count on the tab) and Payouts (per-creator amounts, single and bulk release, self-billing state, releasable count on the tab), then internal notes and the activity log stacked under it. The right column is a sticky rail: the lifecycle bar, the single next-action card, the invoice facts (reference ID when set, payment terms), a collapsed "Previous invoices" list when a voided invoice exists, and the money rows. Notes and activity are reference content, so they sit under the tabs rather than behind one, and activity shares the left column's width so each entry's label and timestamp stay close. There is no Settings tab. The header subtitle stays brand and creation date; a one-line run of unlabelled facts (currency, reference, terms, dates) was tried and read as noise, and activation and completion are already on the lifecycle bar. Draft campaigns keep the single-column form page: there is no settlement to review yet, so tabs and a rail would only add a click.

Cancelling lives in the header overflow menu as a destructive item, shown for active campaigns only, alongside the actions that are useful from anywhere (duplicate, view Stripe invoice, copy link, void invoice).

The lifecycle bar (`lifecycle-stages.ts`) derives Activated, Invoice sent, Invoice paid, Deliverables approved and Payouts released from campaign status, the invoice mirror and the settlement rows. Each stage is judged on its own fact, and the earliest unfinished one is marked current, so a campaign whose invoice is paid while deliverables are still pending reads correctly instead of stalling at the first gap. A paid invoice whose funds have not landed yet counts as Invoice paid done with Payouts released current. A cancelled campaign marks the stage it stopped at rather than showing the rest as pending.

## Cross-reference

See [`./billing.md`](./billing.md) for what activation finalizes (the brand invoice, created as a draft the moment the campaign was) and seeds (the pending payouts), and how the release gates work.
