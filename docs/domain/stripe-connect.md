# Stripe Connect (creator accounts)

Decisions and invariants behind how Eggflame creates, verifies, and onboards a creator's connected Stripe account. See [`./billing.md`](./billing.md) for the overall money flow and [`./self-billed-invoices.md`](./self-billed-invoices.md) for what the merchant configuration unlocks downstream.

## Two account configurations

Creator accounts are created via the v2 Accounts API with **both** configurations attached at once, in `buildCreatorAccountCreateParams` (`src/features/creators/stripe-account-params.ts`):

- **`merchant`**, requesting `card_payments`. This gates the Invoicing API, not card processing. Eggflame never charges a card on a creator's behalf, but even a self-billed invoice marked `paid_out_of_band: true` still requires an active merchant configuration with `card_payments`, or `invoices.create` fails on the connected account. It is a pure API-surface gate.
- **`recipient`**, requesting `stripe_balance.stripe_transfers`. This is what lets the account receive `/v1/transfers`, i.e. the actual payout.

Both must reach capability `status === "active"` before the creator counts as verified.

### Why country is collected at account creation

`identity.country` is required on the v2 create call, and Stripe requires it set before `configuration.recipient` can attach. Because `recipient` is attached at create time (so a single onboarding session covers both configurations), the admin must supply the country up front. Country also seeds the initial settlement-currency default; it's reconciled later from `account.defaults.currency` on the first relevant webhook.

## `stripeVerified`

`Creator.stripeVerified` is the single boolean payout release and self-billed invoice issuance check before transacting. It's derived by the pure `deriveStripeVerified` (`src/features/creators/stripe-verified.ts`) and requires **all** of:

1. Merchant `card_payments` capability `status === "active"`.
2. Recipient `stripe_balance.stripe_transfers` capability `status === "active"`.
3. `requirements.summary.minimum_deadline.status` is `null` or `eventually_due` (no actively-blocking requirement).

**Why capability `status`, not `applied_configurations`:** `applied_configurations` lists `"merchant"` / `"recipient"` as soon as the configuration is attached at create time, long before Stripe has verified anything. Checking it would mark every fresh account verified on creation. Capability `status` is the only field tracking the real lifecycle (`unrequested` → `pending` → `active`).

The admin creator page renders four diagnostic stages off these same fields: account created, onboarding details submitted, payouts enabled (recipient active), invoicing enabled (merchant active). All four green implies `stripeVerified === true` and hides the "Get onboarding link" action; a later re-collected requirement flips a stage back and reintroduces it.

## Stripe webhooks

Two endpoints, two signing secrets. Both verify `stripe-signature`; a verified event with no registered handler is acked HTTP 200 rather than rejected (Stripe retries non-2xx for ~3 days, and post-verification a 400 buys no security); see [`./billing.md`](./billing.md) for the fuller rationale.

### Platform endpoint

`POST /api/stripe/webhook` (`src/app/api/stripe/webhook/route.ts`), verified with `STRIPE_PLATFORM_WEBHOOK_SECRET`. Subscribed to seven `invoice.*` event types, plus `balance.available`, `transfer.*`, `customer.updated`, `customer.tax_id.*`.

Stripe is the source of truth for a brand invoice: the `Invoice.stripeInvoice*` columns are a cache of Stripe's object, never an independent state machine. Six of the seven events re-fetch the invoice from Stripe (`stripe.invoices.retrieve`, not the event payload) and write the fresh values onto the matching row via `syncInvoiceFromStripe`; re-fetching rather than trusting the payload means an out-of-order or replayed event still converges on whatever Stripe currently says.

| Event | What it does |
| --- | --- |
| `invoice.finalized` | Syncs. Draft → open, with number, hosted URL, PDF and due date populated. |
| `invoice.sent` | Syncs. No status change; confirms delivery and refreshes the snapshot. |
| `invoice.paid` | Syncs, stores `Invoice.fundsAvailableAt` from the charge's platform `BalanceTransaction` (informational only, no longer gates release), then triggers `reconcileCampaign` (releases auto-mode payouts whose deliverable is approved, drawing on the platform balance even if this brand's own funds haven't landed yet). Idempotent, so redelivery never double-releases. |
| `invoice.voided` | Syncs (open/uncollectible → void), then runs `voidRevertCampaign`: an active campaign drops its pending payouts and returns to draft so its line items, fees and reference ID become editable again. Idempotent, so a redelivery after re-activation changes nothing. See [`./campaigns.md`](./campaigns.md). |
| `invoice.marked_uncollectible` | Syncs. Open → uncollectible. |
| `invoice.updated` | Syncs. Carries draft edits, partial payments and due-date changes; noisy (fires on every field change) but the only event that carries these. |
| `invoice.deleted` | Deletes the `Invoice` row outright (a row pointing at a dead Stripe id is worse than no row); the campaign falls back to the "retry campaign invoice" state. |

`balance.available` fires when Stripe moves funds from pending to available on the platform balance. The event carries no invoice reference, so `handleBalanceAvailable` sweeps every campaign holding an unreleased auto-mode payout on a paid invoice, with no `fundsAvailableAt` filter, and runs `reconcileCampaign` for each; this is what releases a payout that was previously deferred for `balance_insufficient` once the balance covers it. A redelivered event is a no-op because released payouts already carry a `stripeTransferId`.

The admin void action calls `syncInvoiceFromStripe` before checking status, so a stale row is corrected even if a webhook was missed, and runs the same `voidRevertCampaign` routine as the webhook afterwards, so the campaign returns to draft without waiting for Stripe to call back. The admin invoice detail page does the same refresh-on-load as a backstop; list views don't, to avoid a Stripe call per row. There is no periodic reconciliation job: webhooks, refresh-on-read and `pnpm tsx src/scripts/resync-invoice.ts <id> <id>` cover the gaps found so far.

### Connect endpoint

`POST /api/stripe/webhook/connect` (`src/app/api/stripe/webhook/connect/route.ts`), verified with `STRIPE_CONNECT_WEBHOOK_SECRET`. Because creator accounts are v2, this is a **v2 event destination** (verified via `parseEventNotification`), **not** a v1 Connect endpoint.

**Why v2:** v1 `account.updated` / `capability.updated` only fired reliably during the onboarding submission burst, while capabilities were still `pending`. The asynchronous `pending → active` flip is emitted **only** as a v2 `capability_status_updated` thin event, so v1 wiring left `stripeVerified` stale even after Stripe finished verifying.

**The `events_from` gotcha:** the destination must be created with `events_from: "@self"` (the platform account), not `@accounts`. For platform-controlled v2 accounts, capability/identity/requirements changes fire in the platform's own event context (`context` is `null`), so an `@accounts`-only destination silently receives nothing but the manual ping. `events_from` is immutable, so a destination created with the wrong value must be recreated from scratch, rotating its signing secret.

Subscribed event types, all carrying the account as `related_object` and routed to the same account-refetch-and-rederive handler:

| Event | Why subscribed |
| --- | --- |
| `...[configuration.merchant].capability_status_updated` | `card_payments` flipping `pending → active` (gates invoicing). |
| `...[configuration.recipient].capability_status_updated` | `stripe_balance.stripe_transfers` flipping `pending → active` (gates payouts). |
| `v2.core.account[requirements].updated` | Re-collected requirements should flip the creator back to unverified. |
| `v2.core.account[identity].updated` | Reconciles `taxIdTypes` / `taxCountry`. |
| `v2.core.account[defaults].updated` | Reconciles settlement `currency`. |
| `v2.core.account.updated` | Catch-all account change. |

Any other verified type, including the always-sent `v2.core.event_destination.ping`, is acked 200 without processing.

## Onboarding stable-link bridge

Raw Stripe Account Links are single-use and expire ~5 minutes after minting, so handing one to a creator directly almost always lands them on a dead-end expired-link page later. Instead, admins share a **stable Eggflame-hosted URL** valid ~30 days; the short-lived Stripe link is minted just-in-time on click, so Stripe always sees a fresh one.

This is a deliberately disposable bridge. Once creators have authenticated dashboards, onboarding moves behind a session (resolve creator from session, no URL token) and this whole flow (page, public action, token module, link) deletes as pure code. The design adds **no DB schema or collection**, specifically to make that removal trivial.

### Token

Self-contained, signed, no server state: `base64url({ creatorId, exp }).HMAC-SHA256`, keyed by the existing `BETTER_AUTH_SECRET` (`src/lib/onboarding-token.ts`, `signOnboardingToken` / `verifyOnboardingToken`). Verification recomputes the signature with a constant-time compare and checks expiry, distinguishing `invalid` (tampered/malformed) from `expired`. The token carries no Stripe account id, only `creatorId`, resolved to the account server-side, so a tampered token can't be re-targeted at another account.

**Tradeoff accepted:** no per-creator revocation. Invalidating one leaked URL means rotating the global secret, which invalidates all outstanding links. The ~30-day expiry bounds the exposure window.

**Information-leak decisions:** the expired-link card is safe to show because `expired` is only reachable after the HMAC verifies, i.e. it can't be reached without a genuinely server-signed token. Post-verification cases with a missing creator or Stripe account render a generic "isn't valid" card instead of anything specific, so a URL holder can't learn whether an account exists.

**Redirect decisions (set at mint time):** `refresh_url` points back at the same tokenized page, so an expired-link bounce simply re-mints, no dead end. `return_url` points at a static, non-tokenized page instead, deliberately, to avoid flashing a misleading "incomplete" state before the verification webhook has had a chance to land.

## Rate limiting

The public mint action is guarded by a small in-memory, per-process fixed-window limiter (`src/lib/rate-limit.ts`), 5 requests/minute. The token is verified **before** the limiter runs, so garbage input is rejected for free and never allocates limiter state. The key is the resolved **`creatorId`**, not the client IP: on Cloud Run the forwarded IP is client-spoofable, so an IP key would only add bypass surface without adding protection. No Redis is configured, so the limit is per-instance; accepted at current creator volume.
