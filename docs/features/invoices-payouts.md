# Invoices & Payouts

End-to-end billing flow: Admin creates a campaign (with platform fee rate) → creates Invoice (as draft or auto-finalized, based on brand setting) + Payout (creator's pending payout) → Brand pays via Stripe → Admin releases payout as Stripe Transfer to creator's Connect account.

## Architecture

### Two Independent Entities

**Invoice** — how the brand pays the platform. Thin mapping to a Stripe Invoice.

| Field             | Purpose                        |
| ----------------- | ------------------------------ |
| `stripeInvoiceId` | Links to the Stripe Invoice    |
| `brandId`         | Which brand the invoice is for |
| `campaignId`      | Which campaign (required)      |

**Payout** — how the platform pays the creator. Links to a Stripe Transfer with denormalized fields.

| Field                    | Purpose                                            |
| ------------------------ | -------------------------------------------------- |
| `stripeTransferId`       | Links to the Stripe Transfer (null until released) |
| `stripeTransferAmount`   | Cached transfer amount in cents                    |
| `stripeTransferCurrency` | Cached transfer currency                           |
| `stripeTransferCreatedAt`| Cached transfer creation timestamp                 |
| `selfBillingStatus`      | `pending` / `issued` / `failed` self-billed invoice state |
| `campaignId`             | Which campaign                                     |

The creator is derived through `Campaign → Creator`. The platform fee lives on the campaign as `platformFeeAmount` (cents in campaign currency). Transfer fields are populated when a payout is released and updated via webhooks. A backfill script (`src/scripts/backfill-payout-stripe-fields.ts`) can populate existing records. Self-billed creator invoices issued per released payout are tracked separately on the `CreatorInvoice` model — see [`self-billed-invoices.md`](./self-billed-invoices.md).

### Denormalized Stripe Fields

Invoice financial data (amounts, status, dates, hosted URLs, PDFs) is cached locally on the Invoice model as `stripeInvoice*` fields. These are populated at creation time from the Stripe response and updated via webhooks (e.g., `invoice.paid`). List views read from local data — no per-record Stripe API calls. A backfill script (`src/scripts/backfill-invoice-stripe-fields.ts`) can populate existing records.

### Multi-Currency

- **Brand currency**: `Brand.currency` (default `"EUR"`, ISO 4217). The DB is the source of truth for negotiation; Stripe's `Customer.currency` is a downstream constraint that locks on the first finalized invoice.
  - Sync is one-way: Stripe's `Customer.currency` is read-only and is set automatically by Stripe when the first invoice is finalized in a given currency. We record the negotiated currency on the Stripe Customer's `metadata.eggflame_currency` at creation time so it round-trips to the dashboard. There is no reverse webhook sync — `customer.updated` does not carry meaningful currency changes for this flow.
  - Locking: editable until any of the brand's invoices is finalized (i.e. `stripeInvoiceStatus` is anything other than `null` or `"draft"`). After that, the admin form renders the field read-only with "Locked by the first finalized invoice." `adminSaveBillingInfoAction` enforces this server-side too — `isBrandCurrencyLocked()` lives in `features/brands/db.ts`.
- **Invoices**: Created in the campaign's snapshotted currency (`Campaign.currency`, itself snapshotted from `Brand.currency` at campaign creation). `createStripeInvoice` accepts a `currency` argument (lowercased before sending to Stripe). The denormalized `Invoice.currency` field mirrors the campaign currency at creation time so historical invoices remain readable; `Invoice.stripeInvoiceCurrency` continues to mirror the value Stripe returns on the finalized invoice.
- **Payouts**: Stripe auto-converts EUR to the creator's settlement currency
- **Estimated payout display**: The admin campaign UI shows an estimated payout per line item in the creator's currency (`Creator.currency`, populated from `account.defaults.currency` on Stripe Connect verification). Conversion uses ECB mid-market rates from frankfurter.app, persisted in the `FxRate` collection and lazily refreshed on first access of the day. If the rate cannot be obtained, the estimate is hidden — the EUR invoice is still authoritative. See [`src/lib/fx.ts`](../../src/lib/fx.ts). Stripe applies its own FX at transfer time, so this is an approximation only.

### Platform Fee

Set per campaign at creation time (default 15%). Stored on the Payout record. Applied when the admin releases a payout:

```
platformFeeCents = Math.round(amountPaid × platformFeeRate / 100)
creatorAmount = amountPaid - platformFeeCents
```

## Campaign Activation Flow

When a campaign is activated (draft -> active), the system orchestrates invoice and payout creation:

1. `maybeCreateCampaignInvoice()` validates all creator-linked line items reference Stripe-verified creators
2. Creates a Stripe Invoice for the brand (single line item = total of all campaign line items, EUR)
3. Due date is computed from `brand.paymentTerms` (default 30 days)
4. Campaign `referenceId` is stored in Stripe invoice metadata
5. If the brand has `autoFinalizeInvoices` enabled, the invoice is finalized and sent immediately. Otherwise, it remains a draft for admin review in Stripe.
6. `Invoice` record is created in the database (thin mapping to Stripe)
7. Pending `Payout` records are created for each creator-linked line item (no transfer yet)

Activation can happen via the "Activate Campaign" button on the campaign detail page, or via the "Auto-activate" toggle during campaign creation.

### Invoice Finalization Toggle

Each brand has an `autoFinalizeInvoices` flag (default: `false`). Admins can toggle this on the brand's Billing tab.

- **Off (default)**: Invoices are created as Stripe drafts when campaigns activate. Admins review and manually finalize them in Stripe.
- **On**: Invoices are automatically finalized and sent to the brand upon campaign activation.

## Payout Release

All release flows verify the creator's Stripe account status via `getStripeAccountStatus()` before creating a transfer. If the creator is unverified, the release fails with a clear error message.

### Per-Payout Release

Individual payouts can be released from:
- **Invoice detail page** (`/admin/invoices/[id]`) — each payout row has its own "Release" button
- **Campaign detail page** (`/admin/campaigns/[id]`, Payouts tab) — per-creator release buttons

Uses `adminReleaseSinglePayoutAction` which takes a `payoutId`, gates on `Campaign.status === "completed"` and the creator's Stripe verification, then runs the multi-currency money path:

1. **FX Quote A** — `Brand.currency → EUR` via Stripe FX Quotes API (`features/payouts/fx-quotes.ts`). The EUR Transfer amount is computed per line item with `Math.round`; cumulative rounding contributes to the realised-margin / FX-correction line at campaign settlement (PRD #87 user story #22).
2. **FX Quote B** — `EUR → Creator.currency` locked at Transfer time and passed as `fx_quote` so the creator's landing amount is predictable.
3. **Stripe Transfer** — created via `createStripeTransfer` (`features/payouts/stripe.ts`) with `currency: "eur"`, the connected account as destination, and `source_transaction` **only** for card-paid brand invoices (ACH/SEPA settle later via webhook). The idempotency key is `payout-{payoutId}`.
4. **Self-billed invoice** — issued via the primitive in `features/creator-invoices/issue-self-billed-invoice.ts` (#96). On success, `Payout.selfBillingStatus` flips to `issued`. If the Transfer succeeded but invoice issuance failed, the status flips to `failed` (retryable — re-running the action is safe at every step thanks to `payoutId`-derived idempotency keys at every Stripe call).

Pure transfer-math helpers live in `features/payouts/transfer-math.ts` (EUR pass-through, rounding, multi-line-item summation, realised-margin formula) with unit tests under `transfer-math.test.ts`.

The release flow itself lives in `features/payouts/release-payout.ts` as `releasePayoutCore({ payoutId })`. Both manual and auto callers go through this single function — same eligibility gates, same FX/Transfer/self-billed-invoice sequence, same idempotency keys, same admin-notification surface on Transfer-success / issuance-failure. The manual server action is a thin wrapper that maps the structured outcome (`released` / `already_released` / `deferred` / `ineligible` / `issuance_failed`) to either a return value or an `ActionError`.

### Per-Invoice Release

The admin payouts list page (`/admin/payouts`) has a "Release" button per row for invoices that are paid with pending payouts. This releases all pending payouts for that campaign via `adminReleasePayoutAction`.

### Bulk Release

The admin payouts page (`/admin/payouts`) supports selecting multiple paid invoices and releasing them at once via `adminBulkReleasePayoutsAction`.

### Email Notification

When a payout is successfully released (manual or automatic), the creator receives an email with the campaign name, payout amount (EUR), and a link to their dashboard. The email is sent via `sendPayoutReleasedEmail()` in `features/payouts/email.ts`. A failure to send the email is logged but does not block the payout release.

### Payout Mode

Each creator has a `payoutMode` field (default: `"manual"`). Admins can toggle between `manual` and `auto` on the creator detail page (Settings tab).

- **Manual**: Payouts are only released via admin actions (per-payout, per-invoice, or bulk)
- **Auto**: Auto-mode payouts share the same `releasePayoutCore` as manual mode — same gates, same FX/Transfer/self-billed-invoice sequence, same idempotency, same failure surface. There are two triggers:
  1. `invoice.paid` webhook (`features/invoices/webhooks.ts`) calls `releaseAutoPayoutsForCampaign`. Payouts whose campaign is not yet `completed` are logged as **deferred** (not errors) and retried by the next trigger.
  2. The campaign-status transition to `completed` (`adminTransitionCampaignStatusAction`) calls the same sweep when the brand-side invoice is already paid. Without this, an `invoice.paid` event arriving before the campaign is completed would leave auto payouts deferred forever.

  Ineligible payouts (creator not Stripe-verified, no self-billing agreement, no tax country, etc.) are skipped per-payout — the rest of the loop continues.

### CSV Export

`adminExportPayoutsCsvAction` generates a CSV with columns: Invoice ID, Brand, Creator, Campaign, Amount, Platform Fee, Creator Amount, Status, Payout Status, Paid Date.

## Payout Status (Derived)

Payout status is computed at render time from database fields — not stored. The logic is the same in columns, campaign payouts card, and CSV export:

| Status             | Condition                                      | Meaning                                  |
| ------------------ | ---------------------------------------------- | ---------------------------------------- |
| `released`         | `stripeTransferId` exists                      | Transfer sent to creator                 |
| `pending`          | Invoice is paid, no transfer yet               | Ready for admin to release               |
| `awaiting_payment` | Invoice not yet paid, no transfer              | Blocked on brand paying the invoice      |

## Flow

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    actor Creator
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create campaign + line items
    Admin->>App: Activate campaign
    alt Brand autoFinalizeInvoices = true
        App->>Stripe: Create + finalize + send Invoice (EUR)
    else Brand autoFinalizeInvoices = false
        App->>Stripe: Create draft Invoice (EUR)
    end
    App->>App: Store Invoice + Payout records in DB

    Brand->>Stripe: Pay via hosted invoice page
    Stripe->>App: Webhook: invoice.paid

    alt Creator payoutMode = auto
        App->>Stripe: Verify creator account status
        App->>Stripe: Create Transfer to creator Connect account
        App->>App: Update Payout with stripeTransferId
    else Creator payoutMode = manual
        Admin->>App: Release payout(s) manually
        App->>Stripe: Create Transfer to creator Connect account
        App->>App: Update Payout with stripeTransferId
    end

    Creator->>App: View earnings on dashboard
    App->>Stripe: Fetch transfer details
```

## Key Files

| File                                    | Purpose                                           |
| --------------------------------------- | ------------------------------------------------- |
| `features/invoices/stripe.ts`           | Stripe Invoice helpers                            |
| `features/invoices/db.ts`               | Invoice DB queries + enrichment                   |
| `features/invoices/campaign-invoice.ts` | Auto-invoice + payout orchestration               |
| `features/payouts/stripe.ts`            | Stripe Transfer helpers                           |
| `features/payouts/release-payout.ts`    | Shared release core (manual + auto) + auto-sweep  |
| `features/payouts/db.ts`                | Payout DB queries + enrichment + summary          |
| `features/payouts/email.ts`             | Payout released email notification                |
| `features/payouts/actions/`             | Server actions: release, bulk release, CSV export |
| `app/api/stripe/webhook/route.ts`         | Stripe platform webhook: invoice.paid, transfer.*       |
| `app/api/stripe/webhook/connect/route.ts` | Stripe Connect webhook: account.updated (+ capability.updated, person.updated) |

## Routes

| Route                  | Role    | Purpose                                        |
| ---------------------- | ------- | ---------------------------------------------- |
| `/admin/invoices`      | Admin   | List all invoices                              |
| `/admin/invoices/[id]` | Admin   | Invoice detail + release payout                |
| `/admin/payouts`       | Admin   | Payouts data table + bulk release + CSV export |
| `/dashboard/invoices`  | Brand   | View & pay invoices                            |
| `/dashboard/payouts`   | Creator | View payouts                                   |

## Stripe Webhooks

Two separate endpoints, each with its own signing secret. Both verify the
`stripe-signature` header against their respective secret and reject any event
type outside their allowlist with HTTP 400.

### Platform-account endpoint

`POST /api/stripe/webhook` — verifies signatures via `STRIPE_WEBHOOK_SECRET_PLATFORM`.

In the Stripe dashboard, configure this as a normal (account) endpoint
subscribed to: `invoice.*`, `transfer.*`, `charge.*`, `payment_intent.*`.

| Event | Action |
| --- | --- |
| `invoice.paid` | Finds the matching Invoice record, then auto-releases payouts for creators with `payoutMode: "auto"` (checking Stripe verification first). Manual-mode creators' payouts are left for admin release. |
| `transfer.created` / `transfer.updated` | Updates the payout record if the transfer is already linked, or links an unlinked payout via campaign metadata. |

### Connect endpoint

`POST /api/stripe/webhook/connect` — verifies signatures via `STRIPE_WEBHOOK_SECRET_CONNECT`.

In the Stripe dashboard, configure this as a **Connect** endpoint subscribed to:
`account.updated`, `capability.updated`, `person.updated`. Connected-account
`invoice.*` events will land here in a later slice.

| Event | Action |
| --- | --- |
| `account.updated` | Updates the creator's `stripeVerified` and `currency` fields based on live Stripe account status (`account.defaults.currency`). |
| `capability.updated` / `person.updated` | Acknowledged for visibility; verification state is re-derived from the `account.updated` event Stripe fires alongside. |

### Stripe Verification Caching

The `Organization.stripeVerified` field is kept in sync by the `account.updated` webhook. The automatic payout flow still checks live Stripe status before releasing (belt-and-suspenders).
