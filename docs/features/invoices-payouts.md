# Invoices & Payouts

End-to-end billing flow: Admin creates a campaign (with platform fee rate) → auto-creates Invoice (brand's bill) + Payout (creator's pending payout) → Brand pays via Stripe → Admin releases payout as Stripe Transfer to creator's Connect account.

## Architecture

### Two Independent Entities

**Invoice** — how the brand pays the platform. Thin mapping to a Stripe Invoice.

| Field             | Purpose                           |
|-------------------|-----------------------------------|
| `stripeInvoiceId` | Links to the Stripe Invoice       |
| `brandId`         | Which brand the invoice is for    |
| `campaignId`      | Which campaign (required)         |

**Payout** — how the platform pays the creator. Thin mapping to a Stripe Transfer.

| Field              | Purpose                                    |
|--------------------|--------------------------------------------|
| `stripeTransferId` | Links to the Stripe Transfer (null until released) |
| `platformFeeRate`  | Fee % snapshot at campaign creation time    |
| `campaignId`       | Which campaign (unique — one payout per campaign) |

The creator is derived through `Campaign → Creator`. The `platformFeeRate` lives on the Payout, not the Campaign, to support future multi-creator campaigns.

### Stripe as Source of Truth

All financial data (amounts, status, dates, hosted URLs, PDFs) is fetched live from Stripe's API via `enrichInvoice()` and `enrichPayout()`. The database stores only thin mappings.

### Multi-Currency

- **Invoices**: Always in EUR (`currency: "eur"`)
- **Payouts**: Stripe auto-converts EUR to the creator's settlement currency

### Platform Fee

Set per campaign at creation time (default 15%). Stored on the Payout record. Applied when the admin releases a payout:

```
platformFeeCents = Math.round(amountPaid × platformFeeRate / 100)
creatorAmount = amountPaid - platformFeeCents
```

## Campaign Creation Flow

When a campaign is created with a budget, brand, and creator:
1. `maybeCreateCampaignInvoice()` creates a Stripe Invoice for the brand
2. A Payout record is created with the campaign's `platformFeeRate` (pending — no transfer yet)

The admin can set `platformFeeRate` per campaign (defaults to `PLATFORM_FEE_PERCENT = 15`).

## Invoice Creation (Manual)

Admin selects a campaign and fills out amount/description/due date. No payout is auto-created for manual invoices — the payout should already exist from campaign creation.

## Payout Release

### Single Release

Admin views invoice detail → sees "Release payout" button (only for paid invoices where the campaign's payout has no transfer) → `adminReleasePayoutAction` creates a Stripe Transfer → updates Payout with `stripeTransferId`.

### Bulk Release

The admin payouts page (`/admin/payouts`) supports selecting multiple paid invoices and releasing them at once via `adminBulkReleasePayoutsAction`.

### CSV Export

`adminExportPayoutsCsvAction` generates a CSV with columns: Invoice ID, Brand, Creator, Campaign, Amount, Platform Fee, Creator Amount, Status, Payout Status, Paid Date.

## Flow

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    actor Creator
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create campaign (budget + creator + fee rate)
    App->>Stripe: Auto-create Invoice (EUR, draft)
    App->>App: Store Invoice + Payout in DB

    Admin->>App: Review draft → finalize
    Brand->>Stripe: Pay via hosted invoice page

    Admin->>App: View payouts page
    Admin->>App: Release payout(s)
    App->>Stripe: Create Transfer to creator Connect account
    App->>App: Update Payout with stripeTransferId

    Creator->>App: View earnings on dashboard
    App->>Stripe: Fetch transfer details
```

## Key Files

| File | Purpose |
|------|---------|
| `features/invoices/stripe.ts` | Stripe Invoice helpers |
| `features/invoices/db.ts` | Invoice DB queries + enrichment |
| `features/invoices/campaign-invoice.ts` | Auto-invoice + payout orchestration |
| `features/payouts/stripe.ts` | Stripe Transfer helpers |
| `features/payouts/db.ts` | Payout DB queries + enrichment + summary |
| `features/payouts/actions/` | Server actions: release, bulk release, CSV export |

## Routes

| Route | Role | Purpose |
|-------|------|---------|
| `/admin/invoices` | Admin | List all invoices |
| `/admin/invoices/[id]` | Admin | Invoice detail + release payout |
| `/admin/payouts` | Admin | Payouts data table + bulk release + CSV export |
| `/dashboard/invoices` | Brand | View & pay invoices |
| `/dashboard/payouts` | Creator | View payouts |

## No Webhooks (V1)

Invoice status is fetched live from Stripe when pages load. No webhook endpoint is needed for the initial version.
