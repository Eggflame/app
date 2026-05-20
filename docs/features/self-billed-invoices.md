# Self-Billed Creator Invoices

Each released creator payout produces a self-billed invoice issued via the Stripe Invoicing API on the creator's connected account. The supplier is the creator (issuer of record on Stripe); the customer is Eggflame's legal entity. Stripe assigns the invoice number per connected account, hosts the PDF, and gives Eggflame a hosted URL.

This decouples the brand-side `Invoice` model (how the brand pays the platform) from the creator-side `CreatorInvoice` model (proof-of-expense for each payout). Their lifecycles, recipients, and field sets stay independent — see PRD #87 § Schema delta, story 24.

For the shape of the connected account itself (configurations, capabilities, what `stripeVerified` means), see [`creator-stripe-setup.md`](./creator-stripe-setup.md).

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
| `stripeInvoiceAmount`    | Cents in the **creator's settlement currency** (what Stripe credited via the Transfer). |
| `stripeInvoiceCurrency`  | ISO 4217 lowercase, the creator's settlement currency. |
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
2. Creates an invoice item and an invoice on the connected account in the **creator's settlement currency** (the currency and cents amount that landed on the connected account per the Transfer's expanded `destination_payment` — `Payout.creatorCurrency` / `Payout.creatorCurrencyAmount`), with:
   - `issuer: { type: "self" }` (self-billing posture).
   - `paid_out_of_band: true` at the pay step (funds moved via the Stripe Transfer).
   - **No `on_behalf_of`** — the call is made WITH the Stripe-Account header set to the connected account, which already identifies that account as the issuer. Setting `on_behalf_of` to the same account makes Stripe reject the request with `The 'on_behalf_of' param cannot be set to your own account.`
   - **`pending_invoice_items_behavior: "include"` on `invoices.create`** — in recent API versions the default for standalone (non-subscription) invoices is `exclude`, which silently produces an empty €0 invoice (Stripe then auto-marks zero-amount invoices `paid` on finalize). Without this flag the pre-created invoice item is never pulled in.
   - Line item description prefixed with the campaign reference (`[<ref>] <description>`) — see `formatSelfBilledLineDescription`.
   - Footer text picked by `selfBilledInvoiceFooter`:
     - **EU VAT-registered businesses** (creator has `taxId` and `taxCountry` is in the EU): legal "Self-billing" mention plus reverse-charge text (Article 196 of Council Directive 2006/112/EC).
     - **Everyone else** (non-EU, or no tax id): "Outside scope of EU VAT".
3. Finalizes and pays the invoice out-of-band. The pay step is skipped automatically if the finalized invoice is already `paid` (Stripe does this for zero-amount invoices) so we don't blow up with `Invoice is already paid`.
4. Persists the `CreatorInvoice` row with the denormalized Stripe fields.

### Prerequisites on the Platform row

`Platform.contactEmail` must be set before any self-billed invoice can be issued. Stripe rejects `invoices.create` with `collection_method: send_invoice` if the buyer customer has no email. The issuance primitive throws an early, explicit error if the field is null. Configure it in **Admin → Settings → Billing contact email**.

### Idempotency

Stripe caches request *results* (including 4xx errors) for ~24 hours per idempotency key. A retry that reuses a key gets the cached error back without re-executing — see the `idempotent-replayed: true` response header. To escape this, every issuance attempt bumps `Payout.selfBillingAttempt` and includes it in the key suffix: `payout_<id>_a<n>_invoice`, `payout_<id>_a<n>_invoice_pay`, etc. The first issuance uses `a0`; each retry through `adminRetrySelfBilledInvoiceAction` increments to `a1`, `a2`, … so Stripe always sees a fresh key. Persistence-layer idempotency on `CreatorInvoice.payoutId` ensures we never double-record.

### What you'll see on the connected account in Stripe after a successful issuance

Under the Stripe Connect dashboard for the creator account → **Payments** tab:

- One **Succeeded** row tagged `Paid out of band` with description `Out of band payment for invoice <number>` — this is the self-billed invoice's ledger entry. No real money moves through this row; it just proves the invoice is paid.
- One **Succeeded** row showing the platform's `acct_…` and a `py_…` reference — this is the actual Stripe Transfer landing on the creator's connected account (real money movement). It comes from the payout-release step, not the invoicing step.
- Possibly a **Canceled** row if a prior issuance attempt failed mid-flow before this fix landed — cosmetic residue, no money moved, safe to ignore.

Under the **Invoices** tab there's a single Paid invoice per payout (`EFAOMENI-…` style number, sequential per connected account).

This slice ships the primitive and its persistence only. Wiring it into the payout-release flow is tracked in #97.

## Pure modules

- `isEuCountry(iso2)` — pinned by `eu-countries.test.ts`. Source for the 27-country list is the EU's official member-state list. Case-insensitive; nullish input is treated as "not EU".
- `formatSelfBilledLineDescription(campaign, lineItem)` — pinned by `line-description.test.ts`. Falls back to the campaign id when no `referenceId` is set so the bracket prefix is never empty.
