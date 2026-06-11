# Creator Stripe setup

How an Eggflame creator's connected Stripe account is shaped, and what each piece is for.

## The two configurations

Eggflame creator accounts are created via the v2 Accounts API (`stripe.v2.core.accounts.create`) with **both** configurations attached:

| Configuration | Capability requested                        | Why Eggflame needs it                                                                                                  |
| ------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `merchant`    | `card_payments`                             | Gates the Invoicing API. Required so the connected account can issue self-billed invoices (see [`self-billed-invoices.md`](./self-billed-invoices.md)). Eggflame never actually charges a card on the creator's behalf. |
| `recipient`   | `stripe_balance.stripe_transfers`           | Required to receive `/v1/transfers` from the platform (the actual payout fund movement).                               |

Both must reach capability `status === "active"` before the creator is considered verified. See `buildCreatorAccountCreateParams` in `src/features/creators/stripe-account-params.ts` for the create-time payload.

### Why `card_payments` even though we never charge a card

The Stripe Invoicing API is gated behind the `card_payments` capability on the merchant configuration. Even self-billed invoices marked `paid_out_of_band: true` — which never move money via card — still require the connected account to have an active merchant configuration with `card_payments`. Without it, `invoices.create` fails on the connected account.

This is purely an API-surface gate; no card processing actually happens.

## Why country is collected at account creation

`identity.country` is a required field on the v2 create call, and Stripe requires it set **before** `configuration.recipient` can be attached. Since we attach `recipient` at create time (so the onboarding link covers both configurations in one Express session), the admin must supply the country up front in the "Create creator" dialog.

The country also seeds the creator's settlement currency default. The currency is reconciled later from `account.defaults.currency` on the first `account.updated` webhook.

## What `stripeVerified` means

`Creator.stripeVerified` is the single boolean that downstream code (payouts release, self-billed invoice issuance) checks before transacting against the account. It is derived by the pure `deriveStripeVerified` module (`src/features/creators/stripe-verified.ts`) and flipped by the Connect webhook handler.

The Connect endpoint is a **v2 event destination** (verified with `parseEventNotification`). It re-derives on the v2 account events — `capability_status_updated` (merchant + recipient), `[requirements].updated`, `[identity].updated`, `[defaults].updated`, and the catch-all `v2.core.account.updated` — each refetching the full account and recomputing. The critical one is `capability_status_updated`: the `pending -> active` capability flip happens asynchronously *after* onboarding submission and is emitted **only** as that v2 thin event. The earlier v1 wiring (`account.updated`/`capability.updated`/`person.updated`) missed it, leaving `stripeVerified` stuck at `false` even after Stripe verified the account.

`stripeVerified === true` requires **all** of:

1. Merchant `card_payments` capability `status === "active"`
2. Recipient `stripe_balance.stripe_transfers` capability `status === "active"`
3. `requirements.summary.minimum_deadline.status` is either `null` or `eventually_due` (i.e. no actively-blocking requirements)

**Why capability `status === "active"` and not `applied_configurations`:** the account's `applied_configurations` array contains `"merchant"` / `"recipient"` as soon as the configuration is attached at create time — long before the capability has actually been verified by Stripe. Checking `applied_configurations.includes("recipient")` would mark every fresh account as verified the moment it's created. Capability `status` is the only field that tracks the verification lifecycle (`unrequested` → `pending` → `active`).

## Admin UI stages

The admin creator page renders four diagnostic stages reflecting these fields:

1. **Account created** — `Creator.stripeAccountId` is set
2. **Onboarding details submitted** — `requirements.summary.minimum_deadline.status` is `null` or `eventually_due`
3. **Payouts enabled** — recipient capability is `active`
4. **Invoicing enabled** — merchant capability is `active`

When all four are green, `deriveStripeVerified` returns `true` and the "Generate onboarding link" button is hidden. If Stripe later re-collects requirements (e.g. for periodic re-verification), the relevant stage flips back to incomplete and the button reappears automatically.

## Related

- [`self-billed-invoices.md`](./self-billed-invoices.md) — what the merchant configuration unlocks
- [`payouts.md`](./payouts.md) — what the recipient configuration unlocks
