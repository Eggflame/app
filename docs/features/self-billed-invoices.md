# Self-Billed Creator Invoices

Each released creator payout produces a self-billed invoice issued via the Stripe Invoicing API on the creator's connected account. The supplier is the creator (issuer of record on Stripe); the customer is Eggflame's legal entity. Stripe assigns the invoice number per connected account, hosts the PDF, and gives Eggflame a hosted URL.

This decouples the brand-side `Invoice` model (how the brand pays the platform) from the creator-side `CreatorInvoice` model (proof-of-expense for each payout). Their lifecycles, recipients, and field sets stay independent — see PRD #87 § Schema delta, story 24.

## Model

`CreatorInvoice` (`src/features/creator-invoices/`):

| Field                    | Purpose                                                |
| ------------------------ | ------------------------------------------------------ |
| `stripeInvoiceId`        | Unique. Invoice id on the connected account.           |
| `stripeAccountId`        | Connected account that owns the invoice.               |
| `payoutId`               | Unique. One self-billed invoice per payout.            |
| `campaignId` / `creatorId` | Denormalized for indexed queries.                    |
| `stripeInvoiceNumber`    | Stripe-assigned sequential number (per connected account). |
| `stripeInvoiceStatus`    | Stripe invoice status (`paid`, `open`, …).             |
| `stripeInvoiceAmount`    | Cents in the campaign currency.                        |
| `stripeInvoiceCurrency`  | ISO 4217 lowercase, mirrors campaign currency.         |
| `stripeInvoiceHostedUrl` | Stripe-hosted invoice page.                            |
| `stripeInvoicePdf`       | Stripe-hosted PDF.                                     |
| `stripeInvoicePaidAt`    | When Stripe marked the invoice paid.                   |

`Payout.selfBillingStatus` (`pending` / `issued` / `failed`) tracks whether the self-billed invoice has been generated for that payout.

## Failure recovery

When the Stripe Transfer succeeds but the self-billed invoice step fails, the release action flips `Payout.selfBillingStatus` to `failed` and emits a `self_billing_failed` admin notification (via `emitAdminEvent`). On the campaign page's payouts list, a "Retry self-billed invoice" button appears next to any payout in that state. The button calls `adminRetrySelfBilledInvoiceAction` (`src/features/payouts/actions/admin-retry-self-billed-invoice.ts`), which:

1. Asserts `selfBillingStatus === "failed"` and `stripeTransferId` is set — never re-runs the Transfer.
2. Calls `issueSelfBilledInvoice` directly. Idempotency keys derive from `payoutId`, so double-clicks are safe — the second call short-circuits to the existing `CreatorInvoice` row.
3. On success, flips `selfBillingStatus` to `issued`. On failure, leaves it at `failed` so the row is still retryable.

## Issuance primitive

`issueSelfBilledInvoice(input)` in `src/features/creator-invoices/issue-self-billed-invoice.ts` takes a payout (with the campaign, creator, line item, and platform context) and:

1. Lazy-creates a Stripe `Customer` on the connected account representing Eggflame (legal name + address + tax id from the `Platform` row). Caches the id on `Creator.stripeBuyerCustomerId`.
2. Creates an invoice item and an invoice on the connected account in the campaign currency, with:
   - `on_behalf_of` set to the connected account.
   - `issuer: { type: "self" }` (self-billing posture).
   - `paid_out_of_band: true` at the pay step (funds moved via the Stripe Transfer).
   - Line item description prefixed with the campaign reference (`[<ref>] <description>`) — see `formatSelfBilledLineDescription`.
   - Footer text picked by `selfBilledInvoiceFooter`:
     - **EU VAT-registered businesses** (creator has `taxId` and `taxCountry` is in the EU): legal "Self-billing" mention plus reverse-charge text (Article 196 of Council Directive 2006/112/EC).
     - **Everyone else** (non-EU, or no tax id): "Outside scope of EU VAT".
3. Finalizes and pays the invoice out-of-band.
4. Persists the `CreatorInvoice` row with the denormalized Stripe fields.

Idempotency keys for every Stripe call derive from `payoutId` (`payout_<id>_invoice`, `payout_<id>_invoice_pay`, etc.). Re-running the function never creates a duplicate Stripe invoice or DB row.

This slice ships the primitive and its persistence only. Wiring it into the payout-release flow is tracked in #97.

## Pure modules

- `isEuCountry(iso2)` — pinned by `eu-countries.test.ts`. Source for the 27-country list is the EU's official member-state list. Case-insensitive; nullish input is treated as "not EU".
- `formatSelfBilledLineDescription(campaign, lineItem)` — pinned by `line-description.test.ts`. Falls back to the campaign id when no `referenceId` is set so the bracket prefix is never empty.
