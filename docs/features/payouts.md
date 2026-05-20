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

The creator is derived through `Campaign → Creator`. Transfer fields are populated when a payout is released and updated via webhooks. A backfill script (`src/scripts/backfill-payout-stripe-fields.ts`) can populate existing records.

Pending `Payout` rows are created during campaign activation, one per creator-linked line item — see [`invoices.md`](./invoices.md#campaign-activation-flow).

## Multi-currency

Eggflame holds EUR on the platform account. Stripe handles both currency hops implicitly: brand currency → EUR at brand-invoice payment time, EUR → creator settlement currency at Transfer time. There is no rate lock — the estimate shown to the creator at campaign-creation time is display-only and non-binding. Both Eggflame's EUR margin and the creator's landed amount float with Stripe's spot conversions (which include Stripe's spread, typically ~2% per hop).

### Estimated payout display

The admin campaign UI shows an estimated payout per line item in the creator's currency (`Creator.currency`, populated from `account.defaults.currency` on Stripe Connect verification). Conversion uses ECB mid-market rates from frankfurter.app, persisted in the `FxRate` collection and lazily refreshed on first access of the day. If the rate cannot be obtained, the estimate is hidden — the EUR invoice is still authoritative. See [`src/lib/fx.ts`](../../src/lib/fx.ts).

> Frankfurter is **display-only**. It never touches money paths — actual EUR and creator-side amounts are read back from Stripe after settlement.

## Platform fee

Set per campaign at creation time (default 15%, stored as `Campaign.platformFeeAmount` in cents). Applied when the admin releases a payout:

```
platformFeeCents = Math.round(amountPaid × platformFeeRate / 100)
creatorAmount = amountPaid - platformFeeCents
```

## Payout release

All release flows verify the creator's Stripe account status via `getStripeAccountStatus()` before creating a transfer. If the creator is unverified, the release fails with a clear error message.

### Per-payout release

Individual payouts can be released from:

- **Invoice detail page** (`/admin/invoices/[id]`) — each payout row has its own "Release" button.
- **Campaign detail page** (`/admin/campaigns/[id]`, Payouts tab) — per-creator release buttons.

Uses `adminReleaseSinglePayoutAction`, which takes a `payoutId`, gates on `Campaign.status === "completed"` and the creator's Stripe verification, then runs the money path:

1. **Brand-invoice EUR settlement** — for EUR brands this is a no-op (`eurReceived === brandInvoiceTotal`). For non-EUR brands, `getBrandInvoiceEurSettlement` (`features/payouts/stripe.ts`) reads the EUR cents Stripe credited and the rate Stripe applied from the brand-invoice charge's `balance_transaction`. If the BalanceTransaction is not yet available (ACH/SEPA still settling), the release **defers** with an explicit reason and the admin retries later.
2. **Proportional split** — `proportionalEurSplit({ eurReceivedCents, brandInvoiceTotalCents, lineItemBrandAmountCents })` in `transfer-math.ts` computes the per-line EUR amount as `round(eurReceived × lineItemBrandAmount / brandInvoiceTotal)`. Per-item rounding drift stays bounded by what Stripe credited.
3. **Stripe Transfer** — created via `createStripeTransfer` (`features/payouts/stripe.ts`) with `currency: "eur"`, `expand: ['destination_payment']`, the connected account as destination, and `source_transaction` **only** for card-paid brand invoices (ACH/SEPA settle later via webhook). The idempotency key is `payout-{payoutId}`.
4. **Read back settlement** — `readCreatorSettlement` (`features/payouts/settlement.ts`) inspects the expanded `destination_payment` and the connected-account `BalanceTransaction` to return `{ creatorAmountCents, creatorCurrency, exchangeRate }`. This is the one place that knows Stripe's post-conversion shape — keeping it isolated means a future locked-rate strategy slots in here without touching the release flow.
5. **Persist** — `Payout.brandToEurFxRate` is populated from the brand-invoice BalanceTransaction; `Payout.creatorCurrency` and `Payout.creatorCurrencyAmount` are populated from the creator-side settlement. The legacy FX-quote-id fields are left null on new rows and will be dropped in a follow-up slice.
6. **Self-billed invoice** — issued via the primitive in `features/creator-invoices/issue-self-billed-invoice.ts`. On success, `Payout.selfBillingStatus` flips to `issued`. If the Transfer succeeded but invoice issuance failed, the status flips to `failed` (retryable — re-running the action is safe at every step thanks to `payoutId`-derived idempotency keys at every Stripe call). See [`self-billed-invoices.md`](./self-billed-invoices.md).

The release flow itself lives in `features/payouts/release-payout.ts` as `releasePayoutCore({ payoutId })`. Both manual and auto callers go through this single function — same eligibility gates, same FX/Transfer/self-billed-invoice sequence, same idempotency keys, same admin-notification surface on Transfer-success / issuance-failure. The manual server action is a thin wrapper that maps the structured outcome (`released` / `already_released` / `deferred` / `ineligible` / `issuance_failed`) to either a return value or an `ActionError`.

### Per-invoice release

The admin payouts list page (`/admin/payouts`) has a "Release" button per row for invoices that are paid with pending payouts. Releases all pending payouts for that campaign via `adminReleasePayoutAction`.

### Bulk release

The admin payouts page supports selecting multiple paid invoices and releasing them at once via `adminBulkReleasePayoutsAction`.

## Email notification

When a payout is successfully released (manual or automatic), the creator receives an email with the campaign name and payout amount (EUR). Sent via `sendPayoutReleasedEmail()` in `features/payouts/email.ts`. Email failure is logged but does not block the payout release. (No "view in dashboard" link — there is no creator portal.)

## Payout mode

Each creator has a `payoutMode` field (default: `"manual"`). Admins toggle it on the creator detail page (Settings tab).

- **Manual** — payouts are only released via admin actions (per-payout, per-invoice, or bulk).
- **Auto** — auto-mode payouts share the same `releasePayoutCore` as manual mode — same gates, same FX/Transfer/self-billed-invoice sequence, same idempotency, same failure surface. Two triggers:
  1. `invoice.paid` webhook (`features/invoices/webhooks.ts`) calls `releaseAutoPayoutsForCampaign`. Payouts whose campaign is not yet `completed` are logged as **deferred** (not errors) and retried by the next trigger.
  2. The campaign-status transition to `completed` (`adminTransitionCampaignStatusAction`) calls the same sweep when the brand-side invoice is already paid. Without this, an `invoice.paid` event arriving before the campaign is completed would leave auto payouts deferred forever.

  Ineligible payouts (creator not Stripe-verified, no self-billing agreement, no tax country, etc.) are skipped per-payout — the rest of the loop continues.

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

Configure in the Stripe dashboard as a normal (account) endpoint subscribed to: `invoice.*`, `transfer.*`, `charge.*`, `payment_intent.*`.

| Event                                   | Action                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice.paid`                          | Updates the matching `Invoice` row, then auto-releases payouts for creators with `payoutMode: "auto"` (Stripe verification re-checked first). Manual-mode creators' payouts are left for admin release. |
| `transfer.created` / `transfer.updated` | Updates the payout record if the transfer is already linked, or links an unlinked payout via campaign metadata.                                                                                         |

### Connect endpoint

`POST /api/stripe/webhook/connect` — signatures verified via `STRIPE_CONNECT_WEBHOOK_SECRET`.

Configure in the Stripe dashboard as a **Connect** endpoint subscribed to: `account.updated`, `capability.updated`, `person.updated`. Connected-account `invoice.*` events will land here in a later slice.

| Event                                   | Action                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `account.updated`                       | Updates the creator's `stripeVerified` and `currency` fields based on live Stripe account status (`account.defaults.currency`). |
| `capability.updated` / `person.updated` | Acknowledged for visibility; verification state is re-derived from the `account.updated` event Stripe fires alongside.          |

### Stripe verification caching

`Creator.stripeVerified` is kept in sync by the `account.updated` webhook. The automatic payout flow still checks live Stripe status before releasing (belt-and-suspenders).

## Key files

| File                                      | Purpose                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| `features/payouts/stripe.ts`              | Stripe Transfer helpers                                                      |
| `features/payouts/release-payout.ts`      | Shared release core (manual + auto) + auto-sweep                             |
| `features/payouts/db.ts`                  | Payout DB queries + enrichment + summary                                     |
| `features/payouts/email.ts`               | Payout-released email notification                                           |
| `features/payouts/transfer-math.ts`       | Pure transfer-math helpers (unit-tested): proportional EUR split, platform-fee distribution |
| `features/payouts/settlement.ts`          | Reads creator-side amount/currency/rate from a settled Stripe Transfer       |
| `features/payouts/actions/`               | Server actions: release, bulk release, CSV export, retry self-billed invoice |
| `app/api/stripe/webhook/route.ts`         | Platform webhook: invoice.paid, transfer.\*                                  |
| `app/api/stripe/webhook/connect/route.ts` | Connect webhook: account.updated (+ capability.updated, person.updated)      |
