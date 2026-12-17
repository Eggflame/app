# Stripe Connect (creator accounts)

Decisions and invariants behind how Eggflame creates, verifies, and onboards a creator's connected Stripe account. See [`./billing.md`](./billing.md) for the overall money flow and [`./self-billed-invoices.md`](./self-billed-invoices.md) for what the merchant configuration unlocks downstream.

## Two account configurations

Creator accounts are created via the v2 Accounts API with **both** configurations attached at once, in `buildCreatorAccountCreateParams` (`src/features/creators/stripe-account-params.ts`):

- **`merchant`**, requesting `card_payments`. This gates the Invoicing API, not card processing. Eggflame never charges a card on a creator's behalf, but even a self-billed invoice marked `paid_out_of_band: true` still requires an active merchant configuration with `card_payments`, or `invoices.create` fails on the connected account. It is a pure API-surface gate.
- **`recipient`**, requesting `stripe_balance.stripe_transfers`. This is what lets the account receive `/v1/transfers`, i.e. the actual payout.

Both must reach capability `status === "active"` before the creator counts as verified.

### Why country is collected at account creation

`identity.country` is required on the v2 create call, and Stripe requires it set before `configuration.recipient` can attach. Because `recipient` is attached at create time (so a single onboarding session covers both configurations), the country must be known up front. The creator supplies it in step 1 of the onboarding wizard, stored as `Creator.taxCountry` and limited to the countries Stripe Connect supports (`src/features/creators/stripe-supported-countries.ts`). Country also seeds the initial settlement-currency default; it's reconciled later from `account.defaults.currency` on the first relevant webhook.

## `stripeVerified`

`Creator.stripeVerified` is the single boolean payout release and self-billed invoice issuance check before transacting. It's derived by the pure `deriveStripeVerified` (`src/features/creators/stripe-verified.ts`) and requires **all** of:

1. Merchant `card_payments` capability `status === "active"`.
2. Recipient `stripe_balance.stripe_transfers` capability `status === "active"`.
3. `requirements.summary.minimum_deadline.status` is `null` or `eventually_due` (no actively-blocking requirement).

**Why capability `status`, not `applied_configurations`:** `applied_configurations` lists `"merchant"` / `"recipient"` as soon as the configuration is attached at create time, long before Stripe has verified anything. Checking it would mark every fresh account verified on creation. Capability `status` is the only field tracking the real lifecycle (`unrequested` → `pending` → `active`).

The admin creator page renders four diagnostic stages off these same fields: account created, onboarding details submitted, payouts enabled (recipient active), invoicing enabled (merchant active). All four green implies `stripeVerified === true`; a later re-collected requirement flips a stage back.

## Stripe webhooks

Two endpoints, two signing secrets. Both verify `stripe-signature`; a verified event with no registered handler is acked HTTP 200 rather than rejected (Stripe retries non-2xx for ~3 days, and post-verification a 400 buys no security); see [`./billing.md`](./billing.md) for the fuller rationale.

### Platform endpoint

`POST /api/stripe/webhook` (`src/app/api/stripe/webhook/route.ts`), verified with `STRIPE_PLATFORM_WEBHOOK_SECRET`. The events to enable on each endpoint are in `src/config/stripe-webhook-events.ts`, and `src/config/stripe-webhook-events.test.ts` fails when a route handles an event that list lacks.

Rule: the release adds every listed event to the account's enabled endpoints before the deploy, and never removes one. The job `release-sync` (see [`../engineering/releasing.md`](../engineering/releasing.md#webhook-sync)) does that for both endpoints. Between the sync and the deploy, the revision that still serves acknowledges a new event with 200 and does not process it, so a handler that must not miss an event sent in that window needs a backfill in its own release.

Stripe is the source of truth for a brand invoice: the `Invoice.stripeInvoice*` columns are a cache of Stripe's object, never an independent state machine. Six of the seven `invoice.*` events re-fetch the invoice from Stripe (`stripe.invoices.retrieve`, not the event payload) and write the fresh values onto the matching row via `syncInvoiceFromStripe`; re-fetching rather than trusting the payload means an out-of-order or replayed event still converges on whatever Stripe currently says.

| Event | What it does |
| --- | --- |
| `invoice.finalized` | Syncs. Draft → open, with number, hosted URL, PDF and due date populated. |
| `invoice.sent` | Syncs. No status change; confirms delivery and refreshes the snapshot. |
| `invoice.paid` | Syncs, stores `Invoice.fundsAvailableAt` from the charge's platform `BalanceTransaction` (informational only, no longer gates release), then replies and triggers `reconcileCampaign` after the reply (releases auto-mode payouts whose deliverable is approved, drawing on the platform balance even if this brand's own funds haven't landed yet). Idempotent, so redelivery never double-releases. |
| `invoice.voided` | Syncs (open/uncollectible → void), then runs `voidRevertCampaign`: an active campaign drops its pending payouts and returns to draft so its line items, fees and reference ID become editable again. Idempotent, so a redelivery after re-activation changes nothing. See [`./campaigns.md`](./campaigns.md). |
| `invoice.marked_uncollectible` | Syncs. Open → uncollectible. |
| `invoice.updated` | Syncs. Carries draft edits, partial payments and due-date changes; noisy (fires on every field change) but the only event that carries these. |
| `invoice.deleted` | Deletes the `Invoice` row outright (a row pointing at a dead Stripe id is worse than no row); the campaign falls back to the "retry campaign invoice" state. |
| `charge.refunded` | Finds the invoice through the charge's PaymentIntent (`invoicePayments.list`), re-reads it and its charge, and stores `Invoice.amountRefunded` (cents). Notifies admins when the stored amount rises. |
| `credit_note.created`, `credit_note.voided` | Re-reads the credit note's invoice and stores `Invoice.amountCredited` (pre plus post payment credit notes, cents). Notifies admins when the stored amount rises. |
| `transfer.reversed` | Re-reads the transfer and stores `Payout.transferAmountReversed` (`amount_reversed`) and `Payout.transferReversedAt` (first non-zero reversal, kept). Notifies admins when the stored amount rises. The payout keeps its transfer id. |

The three refund, credit note and reversal handlers write absolute values read from Stripe, never deltas from the payload, and notify only when the stored value changes, so redelivery and out-of-order delivery change nothing. An invoice or transfer that is not ours is acknowledged `200` and logged at info.

`balance.available` fires when Stripe moves funds from pending to available on the platform balance. The event carries no invoice reference, so `handleBalanceAvailable` sweeps every campaign holding an unreleased auto-mode payout on a paid invoice, with no `fundsAvailableAt` filter, and runs `reconcileCampaign` for each after the reply (see [`./billing.md`](./billing.md#reconcilecampaign-coordinator)); this is what releases a payout that was previously deferred for `balance_insufficient` once the balance covers it. A redelivered event is a no-op because released payouts already carry a `stripeTransferId`.

The admin void action calls `syncInvoiceFromStripe` before checking status, so a stale row is corrected even if a webhook was missed, and runs the same `voidRevertCampaign` routine as the webhook afterwards, so the campaign returns to draft without waiting for Stripe to call back. The admin invoice detail page does the same refresh-on-load as a backstop; list views don't, to avoid a Stripe call per row. There is no periodic reconciliation job: webhooks, refresh-on-read and `pnpm tsx src/scripts/resync-invoice.ts <id> <id>` cover the gaps found so far.

### Connect endpoint

`POST /api/stripe/webhook/connect` (`src/app/api/stripe/webhook/connect/route.ts`), verified with `STRIPE_CONNECT_WEBHOOK_SECRET`. Because creator accounts are v2, this is a **v2 event destination** (verified via `parseEventNotification`), **not** a v1 Connect endpoint.

**Why v2:** v1 `account.updated` / `capability.updated` only fired reliably during the onboarding submission burst, while capabilities were still `pending`. The asynchronous `pending → active` flip is emitted **only** as a v2 `capability_status_updated` thin event, so v1 wiring left `stripeVerified` stale even after Stripe finished verifying.

**The `events_from` gotcha:** the destination must be created with `events_from: "@self"` (the platform account), not `@accounts`. For platform-controlled v2 accounts, capability/identity/requirements changes fire in the platform's own event context (`context` is `null`), so an `@accounts`-only destination silently receives nothing but the manual ping. `events_from` is immutable, so a destination created with the wrong value must be recreated from scratch, rotating its signing secret.

Why each event is subscribed. All carry the account as `related_object` and route to the same account-refetch-and-rederive handler:

| Event | Why subscribed |
| --- | --- |
| `...[configuration.merchant].capability_status_updated` | `card_payments` flipping `pending → active` (gates invoicing). |
| `...[configuration.recipient].capability_status_updated` | `stripe_balance.stripe_transfers` flipping `pending → active` (gates payouts). |
| `v2.core.account[requirements].updated` | Re-collected requirements should flip the creator back to unverified. |
| `v2.core.account[identity].updated` | Reconciles `taxIdTypes` / `taxCountry`. |
| `v2.core.account[defaults].updated` | Reconciles settlement `currency`. |
| `v2.core.account.updated` | Catch-all account change. |

Any other verified type, including the always-sent `v2.core.event_destination.ping`, is acked 200 without processing.

## Creator onboarding flow

Creators onboard themselves behind their own session; there is no tokenized public link.

1. An admin invites the creator by email. After setting a password, the creator lands in `/creator`, whose layout redirects to the onboarding wizard (`/creator/onboarding`) while the creator has no channels. A creator who already has channels is sent from the wizard back to `/creator`.
2. The wizard collects the creator name, the owner's name and the country (step 1) and at least one channel (step 2), then saves everything in one idempotent action (`completeOnboardingAction`).
3. Step 3 explains what Stripe will ask for. "Connect with Stripe" runs `connectStripeAction`, which creates the v2 account on first use (from `taxCountry`) and mints a fresh Account Link. "Do this later" goes to Home, where the Set up payouts card offers the same action.

Raw Account Links are single-use and expire about five minutes after minting, so one is never stored or shared: every click mints a new one. The link create carries no idempotency key (`#1065`): a replay would hand back a used link.

The account create is keyed `creator-<creatorId>-account`, so a retry after the account reached Stripe but its id never reached the database gets the same account back, and a creator never gets a second one. The v2 API keeps a key for 30 days, not 24 hours, and runs a failed request again rather than replaying its error. Nothing in the app clears `Creator.stripeAccountId`, so no later create needs a new account. A retry within 30 days whose parameters changed (another country, organization name or the acting member's email) gets an idempotency error and the creator sees "Could not reach Stripe". Both `return_url` and `refresh_url` point at creator Home (`/creator`), so an expired link simply lands the creator back on Home to click again.

The Set up payouts card shows "not connected" only while the creator has no Stripe account. The account is created on the first "Connect with Stripe" click, and the v2 API has no details-submitted flag, so an abandoned onboarding and a requirement that Stripe re-collects later look the same: an account with a blocking requirement. Both show the same "finish your Stripe setup" state, never the first-run state.

Home reconciles the account on load: until `stripeVerified` is true, `loadPayoutSetupState` (`src/features/creator-app/payout-setup.ts`) re-fetches the account through `handleAccountUpdated`, the same handler the Connect webhook uses, so a creator returning from Stripe sees their current state even if the webhook has not landed yet.
