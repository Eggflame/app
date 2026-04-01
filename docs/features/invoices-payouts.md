# Invoices & Payouts

End-to-end billing flow: Admin creates a Stripe Invoice (EUR) → Brand pays via Stripe hosted page → Admin releases payout as a Stripe Transfer to creator's Connect account (auto-converted to their currency).

## Architecture

### Stripe as Source of Truth

The database stores only a **thin mapping** in the `Invoice` model:

| Field              | Purpose                                |
|--------------------|----------------------------------------|
| `stripeInvoiceId`  | Links to the Stripe Invoice            |
| `stripeTransferId` | Links to the Stripe Transfer (payout)  |
| `platformFeeRate`  | Snapshot of fee % at creation time     |
| `brandId`          | Which brand the invoice is for         |
| `creatorId`        | Which creator the payout goes to       |
| `campaignId`       | Optional campaign link                 |

All financial data (amounts, status, dates, hosted URLs, PDFs) is fetched live from Stripe's API via `enrichInvoice()` / `enrichInvoices()` in `features/invoices/db.ts`.

### Multi-Currency

- **Invoices**: Always in EUR (`currency: "eur"`)
- **Payouts**: Stripe auto-converts EUR to the creator's settlement currency when creating a Transfer

### Platform Fee

Hardcoded at `PLATFORM_FEE_PERCENT = 15` in `src/consts.ts`. Applied when the admin releases a payout:

```
platformFeeCents = Math.round(amountPaid × platformFeeRate / 100)
creatorAmount = amountPaid - platformFeeCents
```

## Invoice Creation

Invoices can be created in two ways:

1. **Manual** — Admin fills out the invoice creation form (`/admin/invoices/new`)
2. **Automatic** — When a campaign is created with a budget, brand, and creator, `maybeCreateCampaignInvoice()` auto-generates an invoice. See [campaigns.md](./campaigns.md) for details.

The `createStripeInvoice()` function accepts a `draftOnly` parameter. When true, the invoice is not finalized — it stays as a Stripe draft for admin review. Auto-generated invoices default to draft; manual invoices are finalized immediately.

## Payout Release

### Single Release

Admin views an invoice detail page → sees "Release payout" button (only for paid invoices without an existing transfer) → ConfirmDialog → `adminReleasePayoutAction` creates a Stripe Transfer.

### Bulk Release

The admin payouts page (`/admin/payouts`) supports selecting multiple paid invoices and releasing them at once:

- `adminBulkReleasePayoutsAction` processes each with `Promise.allSettled`
- Partial failures are reported: "Released X payouts. Y failed — check details."
- Each invoice is validated individually (paid status, no existing transfer, creator has Stripe account)

### CSV Export

`adminExportPayoutsCsvAction` generates a CSV with columns: Invoice ID, Brand, Creator, Campaign, Amount, Platform Fee, Creator Amount, Status, Payout Status, Paid Date. Triggered via an "Export CSV" button on the payouts page.

## Flow

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    actor Creator
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create campaign (with budget + creator)
    App->>Stripe: Auto-create Invoice (EUR, draft)
    App->>App: Store thin mapping in DB

    Admin->>App: Review draft → finalize (or auto-finalize)
    Brand->>Stripe: Pay via hosted invoice page

    Admin->>App: View payouts page
    Admin->>App: Bulk-release payouts
    App->>Stripe: Create Transfers to creator Connect accounts
    App->>App: Update stripeTransferIds in DB

    Creator->>App: View earnings on dashboard
    App->>Stripe: Fetch transfer details
```

## Key Files

| File | Purpose |
|------|---------|
| [`features/invoices/stripe.ts`](../../src/features/invoices/stripe.ts) | Stripe helpers (create/retrieve invoices & transfers) |
| [`features/invoices/db.ts`](../../src/features/invoices/db.ts) | DB queries + Stripe enrichment + payout summary |
| [`features/invoices/schema.ts`](../../src/features/invoices/schema.ts) | Zod schemas including `bulkReleasePayoutsSchema` |
| [`features/invoices/actions.ts`](../../src/features/invoices/actions.ts) | Server actions: create, release, bulk release, CSV export |
| [`features/invoices/campaign-invoice.ts`](../../src/features/invoices/campaign-invoice.ts) | Auto-invoice orchestration |

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/invoices` | Admin | List all invoices |
| `/admin/invoices/new` | Admin | Create invoice form |
| `/admin/invoices/[id]` | Admin | Invoice detail + release payout |
| `/admin/payouts` | Admin | Payouts data table + bulk release + CSV export |
| `/dashboard/invoices` | Brand | View & pay invoices |
| `/dashboard/payouts` | Creator | View payouts |

## Unit Tests

First unit tests in the codebase, covering financial business logic:

| Test File | Coverage |
|-----------|----------|
| `features/campaigns/__tests__/status.test.ts` | All valid/invalid status transitions, self-transitions |
| `features/invoices/__tests__/campaign-invoice.test.ts` | Precondition checks, draft vs finalize, cent conversion |
| `features/invoices/__tests__/fee-calculation.test.ts` | Fee math, rounding, payout eligibility rules |

Run with `pnpm test`.

## No Webhooks (V1)

Invoice status is fetched live from Stripe when pages load. No webhook endpoint is needed for the initial version. Webhooks can be added later for real-time status updates if needed.
