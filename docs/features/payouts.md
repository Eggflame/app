# Payouts (Platform → Creator)

How Eggflame pays creators. Each payout is a thin mapping to a Stripe Transfer on the platform account, with denormalized fields for list views. A successful release also issues a self-billed invoice on the creator's connected account — see [`self-billed-invoices.md`](./self-billed-invoices.md).

For the high-level flow (campaign → invoice → payment → payout), see [`billing-overview.md`](./billing-overview.md). For the brand-side billing, see [`invoices.md`](./invoices.md).

## Model

| Field                     | Purpose                                                   |
| ------------------------- | --------------------------------------------------------- |
| `stripeTransferId`        | Links to the Stripe Transfer (null until released)        |
| `stripeTransferAmount`    | Cached transfer amount in cents                           |
| `stripeTransferCurrency`  | Cached transfer currency                                  |
| `stripeTransferCreatedAt` | Cached transfer creation timestamp                        |
| `selfBillingStatus`       | `pending` / `issued` / `failed` self-billed invoice state |
| `campaignId`              | Which campaign                                            |
| `lineItemId`              | Which campaign line item                                  |

The creator is derived through `Campaign → Creator`. Transfer fields are populated when a payout is released and updated via webhooks.

Pending `Payout` rows are created during campaign activation, one per creator-linked line item — see [`invoices.md`](./invoices.md#campaign-activation-flow).

## Multi-currency

The platform balance holds funds in each settlement currency Stripe supports for the account (today: EUR and USD). When the brand invoice is in one of those held currencies, the funds settle on the platform balance without conversion and the Transfer to the creator is created **in the same currency** — no platform-side FX hop. The creator's connected account does whatever conversion (if any) it needs to settle to its bank.

For an unmatched brand currency (e.g. GBP), Stripe converts it to EUR on the platform balance; the Transfer is then created in EUR. The realised conversion is read back from the platform-side BalanceTransaction.

There is no rate lock — the estimate shown to the creator at campaign-creation time is display-only and non-binding. The creator's landed amount floats with Stripe's spot conversions (which include Stripe's spread, typically ~2% per hop).

### Estimated payout display

The admin campaign UI shows an estimated payout per line item in the creator's currency (`Creator.currency`, populated from `account.defaults.currency` on Stripe Connect verification). Conversion uses ECB mid-market rates from frankfurter.app, persisted in the `FxRate` collection and lazily refreshed on first access of the day. If the rate cannot be obtained, the estimate is hidden — the EUR invoice is still authoritative. See [`src/lib/fx.ts`](../../src/lib/fx.ts).

> Frankfurter is **display-only**. It never touches money paths — actual EUR and creator-side amounts are read back from Stripe after settlement.

## Platform fee

Stored per campaign as `Campaign.platformFeeAmount` — a flat **cents** amount in the campaign's currency (default `0`). It is set when the campaign is created and editable on the campaign detail page while in draft. It is included in the brand-side Stripe invoice on activation as part of `sum(lineItems) + platformFeeAmount`.

There is **no rate field** — the fee is a fixed amount, not a percentage. At payout-release time, the brand-side received amount is split proportionally to each line item against the **full brand-invoice total (line items + platform fee)**, so the portion corresponding to the platform fee stays with Eggflame and is never paid out to creators. Under matched-currency settlement `received == brandInvoiceTotal`, so the split degenerates to `lineItemBrandAmount` exactly. The math lives in [`features/payouts/settlement.ts`](../../src/features/payouts/settlement.ts) (denominator construction) and [`features/payouts/transfer-math.ts`](../../src/features/payouts/transfer-math.ts) (proportional distribution).

## Creator Stripe onboarding (stable link)

Before any payout can be released, the creator must complete Stripe Connect onboarding. Raw Stripe Account Links are single-use and expire ~5 minutes after minting, so sending one directly almost always lands the creator on a dead-end expired-link page. Instead, the admin sends a **stable, Eggflame-hosted URL** that stays valid ~30 days; the short-lived Stripe link is minted **just-in-time** when the creator clicks through, so it is always seconds old when Stripe loads.

> This is a deliberately disposable bridge mechanism. Once creators have authenticated dashboards, onboarding moves behind a session (resolve creator from the session, no URL token) and this entire flow — page, public action, token module, link — is deleted as pure code. The design adds **no DB schema or collection** to make that removal trivial.

### Token

The stable URL carries a self-contained, signed token — no server state. Format is `base64url({ creatorId, exp }).HMAC-SHA256`, keyed by the existing `BETTER_AUTH_SECRET`, with a ~30-day `exp`. Verification recomputes the signature (constant-time compare) and checks expiry, distinguishing `invalid` (tampered/malformed) from `expired`. The token carries **no Stripe account id** — `creatorId` resolves to the account server-side, so the URL can't be tampered to target another account.

- Pure module: [`src/lib/onboarding-token.ts`](../../src/lib/onboarding-token.ts) (`signOnboardingToken` / `verifyOnboardingToken`), unit-tested in `onboarding-token.test.ts`.
- **Tradeoff:** no per-creator revocation — invalidating a single leaked URL requires rotating the global secret. The 30-day expiry bounds exposure. Accepted for this bridge.

### Flow

1. **Admin** clicks "Get onboarding link" on the creator detail page (`StripeConnectSection`). `adminCreateOnboardingLinkAction` signs a token and returns the stable URL `/stripe/onboarding/<token>` (copy-to-clipboard). It no longer mints a Stripe link directly.
2. **Creator** opens `/stripe/onboarding/[token]` — a public server component. It verifies the token and loads a minimal creator projection (`getCreatorForOnboarding`: Stripe status + org name only). Gating uses the **denormalized `stripeVerified` flag** — no live Stripe call on page load:
   - Already verified → "all set up" confirmation, no button.
   - Not onboarded → "Set up your payment account" button.
   - Expired token → "this link has expired, ask for a new one" card. Safe to surface because `expired` is only reachable *after* the HMAC signature verifies, so it can't be reached without a server-signed token and leaks no account state.
   - Invalid token, or (post-verification) missing creator/Stripe account → generic "isn't valid" card. The post-verification cases stay generic so we don't leak whether a creator/account exists to anyone holding the URL.
3. **Creator clicks the button** → `createOnboardingLinkAction` (public, unauthenticated, rate-limited) verifies the token, resolves the creator, mints a fresh Stripe Account Link, and returns `{ url }`. The client redirects via `window.location.assign`, with a spinner while minting.
4. **Stripe redirect URLs** (set at mint time): `refresh_url` → the same `/stripe/onboarding/<token>` page, so an expired-link bounce simply re-mints — no dead end. `return_url` → the static `/stripe/return` ("we're verifying your details") page, deliberately not the tokenized page, to avoid flashing a misleading "incomplete" state before the verification webhook lands.

### Rate limiting

The public mint action is guarded by a small **in-memory, per-process** fixed-window limiter ([`src/lib/rate-limit.ts`](../../src/lib/rate-limit.ts)) — 5 requests/minute — as cheap insurance on a public, Stripe-touching endpoint. The token is verified **before** the limiter runs, so only signature-valid requests allocate limiter state (garbage input is rejected for free), and the key is the resolved **creatorId**, not the client IP: on Cloud Run the forwarded IP is untrustworthy and client-spoofable, so an IP key would only add bypass surface. No Redis is configured, so the limit is per-instance; acceptable given tiny creator volume, to be revisited if deployed multi-instance.

## Payout release

### The two gates

A payout becomes releasable only when **both** independent conditions hold, in either order:

1. **Deliverable approved** — the admin has signed off the creator's work (see [`deliverables.md`](./deliverables.md)).
2. **Brand invoice paid** — releasing before the brand has paid would put Eggflame in the red.

These replace the old single "campaign completed" gate — completion no longer gates release; it is itself the rollup of these same two facts across every line item. The pure predicate `releasablePayoutGate` ([`features/payouts/eligibility.ts`](../../src/features/payouts/eligibility.ts)) is the client-safe UI mirror — it checks _not already released → deliverable approved → invoice paid → amount > 0_ and surfaces the first failing reason as a tooltip. The server enforces the same gates inside `releasePayout`: an unapproved deliverable or unpaid invoice returns a **`deferred`** result (not an error), so a premature trigger is a no-op the next trigger retries. Live Stripe checks (creator verified, self-billing agreed, tax country) are server-only via `creatorPayoutEligibility`.

All release flows verify the creator's Stripe account status via `getStripeAccountStatus()` before creating a transfer. If the creator is unverified, the release fails with a clear error message.

### Per-payout release

Individual payouts can be released from:

- **Invoice detail page** (`/admin/invoices/[id]`) — each payout row has its own "Release" button.
- **Campaign detail page** (`/admin/campaigns/[id]`, Payouts tab) — per-creator release buttons.

Uses `adminReleaseSinglePayoutAction`, which takes a `payoutId`, gates on the two conditions above (deliverable approved + invoice paid) plus the creator's Stripe verification, then runs the money path:

1. **Brand-side settlement** — `resolveBrandSideSettlement` (`features/payouts/settlement.ts`) is the single entry point for everything we need before the Transfer: it determines the settlement currency (brand currency for held settlement currencies; otherwise the currency Stripe credited the platform balance in), reads the brand-invoice BalanceTransaction only for the unmatched-currency path, computes the per-line amount via `round(received × lineItemBrandAmount / brandInvoiceTotal)`, and resolves `source_transaction` (set **only** for card-paid brand invoices; ACH/SEPA settle later via webhook). Returns a tagged union — `resolved` / `deferred` / `ineligible` — that the orchestrator maps directly to its result shape. If the BalanceTransaction is not yet available, the release **defers** with an explicit reason and the admin retries later.
2. **Stripe Transfer** — created via `createStripeTransfer` (`features/payouts/stripe.ts`) in the settlement currency returned above, with `expand: ['destination_payment']`, the connected account as destination, and the resolved `source_transaction`. The idempotency key is `payout-{payoutId}`.
3. **Read back settlement** — `readCreatorSettlement` (`features/payouts/settlement.ts`) inspects the expanded `destination_payment` and the connected-account `BalanceTransaction` to return `{ creatorAmountCents, creatorCurrency, exchangeRate }`. This is the one place that knows Stripe's post-conversion shape — keeping it isolated means a future locked-rate strategy slots in here without touching the release flow.
4. **Persist** — `Payout.creatorCurrency` and `Payout.creatorCurrencyAmount` are populated from the creator-side settlement.
5. **Self-billed invoice** — issued via the primitive in `features/self-billed-invoices/issue.ts`. On success, `Payout.selfBillingStatus` flips to `issued`. If the Transfer succeeded but invoice issuance failed, the status flips to `failed` (retryable — re-running the action is safe at every step thanks to `payoutId`-derived idempotency keys at every Stripe call). See [`self-billed-invoices.md`](./self-billed-invoices.md).

The release flow itself lives in `features/payouts/release-payout.ts` as `releasePayout({ payoutId })`. Both manual and auto callers go through this single function — same eligibility gates, same FX/Transfer/self-billed-invoice sequence, same idempotency keys, same admin-notification surface on Transfer-success / issuance-failure. The manual server action is a thin wrapper that maps the structured outcome (`released` / `already_released` / `deferred` / `ineligible` / `issuance_failed`) to either a return value or an `ActionError`.

### Per-invoice release

The admin payouts list page (`/admin/payouts`) has a "Release" button per row for invoices that are paid with pending payouts. Releases all pending payouts for that campaign via `adminReleasePayoutAction`.

### Bulk release

The admin payouts page supports selecting multiple paid invoices and releasing them at once via `adminBulkReleasePayoutsAction`.

## Payout mode

Each creator has a `payoutMode` field (default: `"manual"`). Admins toggle it on the creator detail page (Settings tab).

- **Manual** — payouts are only released via admin actions (per-payout, per-invoice, or bulk). Manual mode is left releasable but never auto-released, even once both gates pass.
- **Auto** — auto-mode payouts share the same `releasePayout` as manual mode — same gates, same FX/Transfer/self-billed-invoice sequence, same idempotency, same failure surface. Release is driven by the **`reconcileCampaign` coordinator** ([`features/campaigns/reconcile.ts`](../../src/features/campaigns/reconcile.ts)) rather than a one-shot sweep.

### The `reconcileCampaign` coordinator

Because the two gates can arrive in either order, a single idempotent coordinator owns "do whatever the current state now allows." It is invoked by **two triggers**:

  1. **Deliverable approval** — `adminApproveDeliverableAction` calls it after a successful approve (best-effort; a throw is logged and the `invoice.paid` trigger retries).
  2. **`invoice.paid` webhook** — `features/invoices/webhooks.ts` calls it when the brand pays.

On every call it **re-reads** the campaign's line items, deliverable statuses, and invoice-paid state, then: (a) for each line item whose deliverable is `approved`, releases its **auto-mode** payouts via `releasePayout` (skipping any that already have a `stripeTransferId`, so redelivery never double-pays); and (b) flips `active → completed` once `isCampaignComplete` holds. Manual-mode payouts and not-yet-approved deliverables are simply left for a later call. Ineligible payouts (creator not Stripe-verified, no self-billing agreement, no tax country, etc.) are skipped per-payout — the loop continues. Re-reading state each call is what makes approve-then-pay and pay-then-approve converge to the same end state.

## CSV export

`adminExportPayoutsCsvAction` generates a CSV with columns: Invoice ID, Brand, Creator, Campaign, Amount, Platform Fee, Creator Amount, Status, Payout Status, Paid Date.

## Payout status (derived)

Payout status is computed at render time from database fields — not stored. The logic is the same in columns, the campaign payouts card, and CSV export:

| Status             | Condition                         | Meaning                             |
| ------------------ | --------------------------------- | ----------------------------------- |
| `released`         | `stripeTransferId` exists         | Transfer sent to creator            |
| `pending`          | Invoice is paid, no transfer yet  | Ready for admin to release          |
| `awaiting_payment` | Invoice not yet paid, no transfer | Blocked on brand paying the invoice |

## Routes

| Route            | Role  | Purpose                                        |
| ---------------- | ----- | ---------------------------------------------- |
| `/admin/payouts` | Admin | Payouts data table + bulk release + CSV export |

Creators have no in-app view — they receive an email when a payout is released and can see the transfer in their Stripe Express dashboard.

## Stripe webhooks

Two separate endpoints, each with its own signing secret. Both verify the `stripe-signature` header and reject any event type outside their allowlist with HTTP 400.

### Platform-account endpoint

`POST /api/stripe/webhook` — signatures verified via `STRIPE_PLATFORM_WEBHOOK_SECRET`.

Configure in the Stripe dashboard as a normal (account) endpoint subscribed to: `invoice.*`, `transfer.*`, `customer.updated`, `customer.tax_id.*`, `charge.*`, `payment_intent.*`.

| Event                                   | Action                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice.paid`                          | Updates the matching `Invoice` row, then calls `reconcileCampaign` — which releases auto-mode payouts whose deliverable is already approved (Stripe verification re-checked first) and auto-completes the campaign if all deliverables are signed off. Manual-mode and not-yet-approved payouts are left for a later trigger. |
| `transfer.created` / `transfer.updated` | Updates the payout record if the transfer is already linked, or links an unlinked payout via campaign metadata.                                                                                         |

### Connect endpoint

`POST /api/stripe/webhook/connect` — signatures verified via `STRIPE_CONNECT_WEBHOOK_SECRET`.

Creator accounts are v2 (`stripe.v2.core.accounts.*`), so this is a **v2 event destination** (verified with `parseEventNotification`), not a v1 Connect endpoint. Subscribe it to exactly the types below — the shared handler rejects any unlisted type with 400. Every handled type carries the account as `related_object`, and all route to `handleAccountUpdated`, which refetches the full account and re-derives `stripeVerified` plus the denormalized `currency`/`taxIdType`/`taxCountry` fields.

| Event                                                                | Why it's subscribed                                                                 |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `...[configuration.merchant].capability_status_updated`              | `card_payments` flipping `pending -> active` (gates invoicing).                     |
| `...[configuration.recipient].capability_status_updated`             | `stripe_balance.stripe_transfers` flipping `pending -> active` (gates payouts).     |
| `v2.core.account[requirements].updated`                              | Re-collected requirements should flip the creator back to unverified.               |
| `v2.core.account[identity].updated`                                  | Reconciles `taxIdType` / `taxCountry`.                                              |
| `v2.core.account[defaults].updated`                                  | Reconciles settlement `currency` from `defaults.currency`.                          |
| `v2.core.account.updated`                                            | Catch-all account change.                                                           |

**Why v2, not v1:** the v1 `account.updated`/`capability.updated`/`person.updated` events only reliably fired during the onboarding *submission* burst, while capabilities were still `pending`. The asynchronous `pending -> active` flip on a v2 account is emitted **only** as a v2 `capability_status_updated` thin event, so the old v1 wiring left `stripeVerified` stale once Stripe finished verifying.

### Stripe verification caching

`Creator.stripeVerified` is kept in sync by the capability/requirements events above. The automatic payout flow still checks live Stripe status before releasing (belt-and-suspenders).

## Key files

| File                                      | Purpose                                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `features/payouts/stripe.ts`              | Stripe Transfer helpers                                                                                                |
| `features/payouts/release-payout.ts`      | Shared release core (manual + auto) — single `releasePayout({ payoutId })` entry point                                 |
| `features/payouts/eligibility.ts`         | `releasablePayoutGate` (pure UI gate) + `creatorPayoutEligibility` (live Stripe checks)                                |
| `features/campaigns/reconcile.ts`         | `reconcileCampaign` coordinator — auto-release + auto-completion on approval / `invoice.paid`                          |
| `features/payouts/db.ts`                  | Payout DB queries + enrichment + summary                                                                               |
| `features/payouts/email.ts`               | Payout-released email notification                                                                                     |
| `features/payouts/transfer-math.ts`       | Platform-fee distribution across payouts (unit-tested)                                                                 |
| `features/payouts/settlement.ts`          | Brand-side settlement (`resolveBrandSideSettlement`), proportional EUR split, and creator-side `readCreatorSettlement` |
| `features/payouts/actions/`               | Server actions: release, bulk release, CSV export, retry self-billed invoice                                           |
| `app/api/stripe/webhook/route.ts`         | Platform webhook: invoice.paid, transfer.\*                                                                            |
| `app/api/stripe/webhook/connect/route.ts` | Connect webhook (v2 event destination): account capability/requirements/identity/defaults events                       |
