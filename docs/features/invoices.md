# Invoices (Brand → Platform)

How brands pay Eggflame. Each invoice is a thin mapping to a Stripe Invoice on the platform account, denormalized for list-view performance.

For the high-level flow (campaign → invoice → payment → payout), see [`billing-overview.md`](./billing-overview.md). For the creator-side disbursement, see [`payouts.md`](./payouts.md).

## Model

| Field             | Purpose                                                             |
| ----------------- | ------------------------------------------------------------------- |
| `stripeInvoiceId` | Links to the Stripe Invoice                                         |
| `brandId`         | Which brand the invoice is for                                      |
| `campaignId`      | Which campaign (required)                                           |
| `currency`        | Snapshot of the campaign's currency at invoice creation             |
| `stripeInvoice*`  | Denormalized Stripe fields (status, amount, dates, hosted URL, PDF) |

### Denormalized Stripe fields

Invoice financial data (amounts, status, dates, hosted URLs, PDFs) is cached locally as `stripeInvoice*` fields on the `Invoice` model. They are populated at creation time from the Stripe response and updated via webhooks (notably `invoice.paid`). List views read from local data — no per-record Stripe API calls. A backfill script (`src/scripts/backfill-invoice-stripe-fields.ts`) can populate existing rows.

## Multi-currency

### Brand currency

`Brand.currency` (ISO 4217, default `"EUR"`) is the source of truth during negotiation. Stripe's `Customer.currency` is a downstream constraint that locks on the first finalized invoice in that currency.

- **One-way sync.** Stripe's `Customer.currency` is read-only and is set automatically by Stripe when the first invoice is finalized. We write the negotiated currency to the Stripe Customer's `metadata.currency` at creation time so it round-trips to the Stripe dashboard. There is no reverse webhook sync — `customer.updated` does not carry meaningful currency changes for this flow.
- **Locking.** `Brand.currency` is editable until any of the brand's invoices is finalized (i.e. `stripeInvoiceStatus` is anything other than `null` or `"draft"`). After that, the admin form renders the field read-only with "Locked by the first finalized invoice." `adminSaveBillingInfoAction` enforces this server-side; `isBrandCurrencyLocked()` lives in `features/brands/db.ts`.

### Invoice currency

Invoices are created in the campaign's snapshotted currency (`Campaign.currency`, itself snapshotted from `Brand.currency` at campaign creation). `createStripeInvoice` accepts a `currency` argument (lowercased before sending to Stripe). The denormalized `Invoice.currency` mirrors the campaign currency at creation time so historical invoices remain readable; `Invoice.stripeInvoiceCurrency` mirrors the value Stripe returns on the finalized invoice.

## Campaign activation flow

When an admin activates a campaign (draft → active), `maybeCreateCampaignInvoice()` runs:

1. Validates all creator-linked line items reference Stripe-verified creators.
2. Creates a Stripe Invoice for the brand (single line item = total of all campaign line items + platform fee, in the campaign currency).
3. Due date computed from `Brand.paymentTerms` (default 30 days).
4. Campaign `referenceId` stored in Stripe invoice metadata.
5. If `Brand.autoFinalizeInvoices` is true, the invoice is finalized and sent immediately. Otherwise it remains a Stripe draft for admin review.
6. `Invoice` record persisted (thin mapping to Stripe).
7. Pending `Payout` records created for each creator-linked line item — see [`payouts.md`](./payouts.md).

If any step fails, activation is aborted and no partial state persists.

### Invoice finalization toggle

Each brand has an `autoFinalizeInvoices` flag (default: `false`), togglable on the brand's Billing tab.

- **Off (default)** — invoices land in Stripe as drafts. Admins review and finalize manually in the Stripe dashboard.
- **On** — invoices are automatically finalized and sent to the brand on campaign activation.

## Brand payment

There is no in-app pay-invoice surface. Brands pay through the **Stripe-hosted invoice page** — the URL is in `invoice.hosted_invoice_url` and is included in the email Stripe sends to the brand on finalization.

## Routes

| Route                  | Role  | Purpose                             |
| ---------------------- | ----- | ----------------------------------- |
| `/admin/invoices`      | Admin | List all invoices                   |
| `/admin/invoices/[id]` | Admin | Invoice detail + per-payout release |

The detail page also surfaces the line-item-level payout release buttons — that flow lives in [`payouts.md`](./payouts.md#payout-release).

## Webhook

`invoice.paid` (on the platform-account endpoint `POST /api/stripe/webhook`):

- Updates the matching `Invoice` row's denormalized fields (status, paid timestamp, etc.).
- Calls `reconcileCampaign`, which releases auto-mode payouts whose deliverable is already approved and auto-completes the campaign once all are signed off. Manual-mode and not-yet-approved payouts are left for a later trigger. See [`payouts.md`](./payouts.md#the-reconcilecampaign-coordinator) for the rules.

The endpoint is described in full in [`payouts.md`](./payouts.md#stripe-webhooks), since most of its surface area (`transfer.*`) is payout-side.

## Key files

| File                                    | Purpose                                           |
| --------------------------------------- | ------------------------------------------------- |
| `features/invoices/stripe.ts`           | Stripe Invoice helpers                            |
| `features/invoices/db.ts`               | Invoice DB queries + enrichment                   |
| `features/invoices/campaign-invoice.ts` | Auto-invoice + payout orchestration on activation |
| `features/invoices/webhooks.ts`         | `invoice.paid` handler                            |
