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
creatorAmount = invoiceAmountPaid - (invoiceAmountPaid × platformFeeRate / 100)
```

## Flow

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    actor Creator
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create invoice (brand, creator, amount)
    App->>Stripe: Create & finalize Invoice (EUR)
    App->>App: Store thin mapping in DB

    Brand->>App: View invoices in dashboard
    Brand->>Stripe: Pay via hosted invoice page

    Admin->>App: View invoice (fetches live status from Stripe)
    Admin->>App: Release payout
    App->>Stripe: Create Transfer to creator's Connect account
    App->>App: Update stripeTransferId in DB

    Creator->>App: View payouts in dashboard
    App->>Stripe: Fetch transfer details
```

## Key Files

| File | Purpose |
|------|---------|
| [`features/invoices/stripe.ts`](../../src/features/invoices/stripe.ts) | Stripe helpers (create/retrieve invoices & transfers) |
| [`features/invoices/db.ts`](../../src/features/invoices/db.ts) | DB queries + Stripe enrichment |
| [`features/invoices/schema.ts`](../../src/features/invoices/schema.ts) | Zod validation schemas |
| [`features/invoices/actions.ts`](../../src/features/invoices/actions.ts) | `adminCreateInvoiceAction`, `adminReleasePayoutAction` |

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/invoices` | Admin | List all invoices |
| `/admin/invoices/new` | Admin | Create invoice form |
| `/admin/invoices/[id]` | Admin | Invoice detail + release payout |
| `/dashboard/invoices` | Brand | View & pay invoices |
| `/dashboard/payouts` | Creator | View payouts |

## No Webhooks (V1)

Invoice status is fetched live from Stripe when pages load. No webhook endpoint is needed for the initial version. Webhooks can be added later for real-time status updates if needed.
