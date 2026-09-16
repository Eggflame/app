# Billing

Two independent halves that share no entities and no money, linked only by `campaignId`:

- **Invoices** (brand pays Eggflame): a thin mapping to a Stripe Invoice on the platform account.
- **Payouts** (Eggflame pays creators): a thin mapping to Stripe Transfers, plus a creator-side self-billed invoice (see [`./self-billed-invoices.md`](./self-billed-invoices.md)).

A campaign produces one `Invoice` and N `Payout` rows (one per creator-linked line item). The brand paying does not automatically move money to creators - release is gated separately. See [`./campaigns.md`](./campaigns.md) for the campaign status lifecycle.

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    participant App as Eggflame
    participant Stripe

    Admin->>App: Activate campaign
    App->>Stripe: Create, finalize, and send Invoice
    App->>App: Store Invoice + pending Payout rows

    note over Admin,Stripe: Gate 1 (deliverable approved) + Gate 2 (invoice paid), either order

    Admin->>App: Approve deliverable(s)
    Brand->>Stripe: Pay hosted invoice
    Stripe->>App: webhook: invoice.paid

    note over App: reconcileCampaign re-reads state, releases ready auto-mode payouts

    App->>Stripe: Transfer to creator + self-billed invoice
    App->>App: Complete campaign once all deliverables approved + invoice paid
```

## Release gates

A payout is releasable once **both** hold, in either order:

1. Deliverable approved (see [`./campaigns.md`](./campaigns.md)) - unapproval is forbidden once a payout transfer has fired for that line item; money moving freezes sign-off.
2. Brand invoice paid.

Creators are paid as soon as the platform's Stripe balance can cover the payout, even if this brand's own payment hasn't settled yet - pooled-fund fronting is accepted. `invoice.paid` still stores `Invoice.fundsAvailableAt` from the charge's platform `BalanceTransaction.available_on`, but it's informational only and no longer gates release. If the platform balance is genuinely short, Stripe's Transfer call itself rejects with `balance_insufficient`; `releasePayout` turns that into a `deferred` result with a shortfall message (current balance, amount short) rather than a generic failure, and the payout stays releasable. Admin then chooses to top up the Stripe balance or wait for this invoice's funds to land, both of which land back at the same release action once the balance is sufficient.

Completion is not a separate gate - `isCampaignComplete` is the rollup of these two facts across every line item, plus a third: every payout on the campaign has a Stripe transfer id. A campaign with no deliverables never auto-completes, and neither does one with a manual-mode payout still sitting unreleased. `releasePayout` returns a `deferred` result (not an error) when a gate isn't met yet, so a premature trigger is a no-op that a later trigger retries safely.

### `reconcileCampaign` coordinator

Because approval, payment, and release can land in any order, `reconcileCampaign` (`src/features/campaigns/reconcile.ts`) re-reads campaign/deliverable/invoice/payout state fresh on every call rather than trusting the event that fired it, and is invoked after every event that can move that state: deliverable approval, the `invoice.paid` webhook, the `balance.available` webhook, and a manual single or bulk payout release. This is what makes approve-then-pay and pay-then-approve converge to the same end state, and what lets a manual release complete the campaign on its own. It skips any payout that already has a `stripeTransferId`, so redelivery of a webhook or a re-approval never double-pays. A release made earlier in the same call is counted immediately, so the last payout to release also completes the campaign in that pass. The `balance.available` trigger re-runs reconciliation for every campaign holding an unreleased auto-mode payout on a paid invoice, with no funds-available date filter, so a balance top-up releases every payout it now covers.

## Brand currency

- `Brand.currency` is the negotiation source of truth. Stripe's `Customer.currency` is read-only downstream and locks automatically the first time an invoice in that currency is finalized.
- We write the negotiated currency to the Stripe Customer's `metadata.currency` at creation so it round-trips to the Stripe dashboard (no reverse webhook sync exists for this).
- `Brand.currency` stays editable until any of the brand's invoices is finalized; enforced server-side (`isBrandCurrencyLocked` in `src/features/brands/db.ts`), not just a disabled form field.
- Campaign `referenceId`, when set, is rendered as a visible Stripe `custom_fields` entry labelled "Reference Number" on the hosted invoice page and PDF (`src/features/invoices/stripe.ts`). It is not written to invoice metadata.

## Invoice finalization

Activation always creates, finalizes, and sends the Stripe invoice in one step; a campaign invoice is never left as a Stripe draft. There is no in-app pay-invoice surface - brands pay through the Stripe-hosted invoice page (`invoice.hosted_invoice_url`).

## Settlement math

The platform balance holds funds in whatever settlement currencies Stripe supports for the account (today EUR and USD). When the brand invoice currency matches a held settlement currency, funds settle without conversion and the creator Transfer is created in that **same currency** - no platform-side FX hop. For an unmatched currency (e.g. GBP), Stripe converts to EUR on the platform balance and the Transfer is created in EUR; the realised conversion is read back from the platform-side `BalanceTransaction`, never recomputed locally.

There is **no rate lock**: the estimate shown to the creator at campaign-creation time is display-only and non-binding, and the creator's landed amount floats with Stripe's spot conversion at transfer time.

The platform fee (`Campaign.platformFeeAmount`) is a flat cents amount with no rate field. At release time the received amount is split proportionally against the **full brand-invoice total** (line items + creator VAT + platform fee), so the fee's share of any conversion loss/gain stays with Eggflame rather than the creator: `round(received * lineItemBrandAmount / brandInvoiceTotal)`. Under matched-currency settlement `received == brandInvoiceTotal`, so this degenerates to the exact line amount.

The brand invoice total is computed by `campaignInvoiceTotals` (`src/features/campaigns/invoice-totals.ts`): sum of line-item amounts, plus each line's VAT (`vatCents`, derived server-side from the creator's `VatTreatment`), plus the platform fee. Campaign activation, brand-side settlement resolution, and every admin totals display call this one function rather than recomputing the sum locally.

The math lives in [`../src/features/payouts/settlement.ts`](../../src/features/payouts/settlement.ts) (denominator/currency resolution, `resolveBrandSideSettlement`) and [`../src/features/payouts/transfer-math.ts`](../../src/features/payouts/transfer-math.ts) (the proportional split itself).

## Brand VAT

Dutch brands owe 21% VAT on top of the invoice, separately from any creator-side VAT baked into `campaignInvoiceTotals`. `deriveBrandVatTreatment` (`src/features/brands/vat-treatment.ts`) reads `Brand.billingAddress.country`: `"NL"` (case-insensitive) maps to `"nl_vat"`, everything else (including a missing address) to `"none"`. This is a two-value subset of the creator-side `VatTreatment` type, reused rather than duplicated.

Activation and invoice retry both call `deriveBrandVatTreatment` and, for a Dutch brand, resolve the platform's shared NL VAT tax rate (`ensureNlVatTaxRate`, idempotency key `platform-nl-vat-tax-rate`, `inclusive: false`) and pass it to Stripe as the invoice's `default_tax_rates`. Stripe computes and applies the tax at finalization; the resulting amount is read back via `stripeInvoiceTaxCents` (sum of `total_taxes[].amount`) and mirrored onto `Invoice.stripeInvoiceTax` alongside the other Stripe fields.

Brand VAT is display-only everywhere in the admin UI ("VAT 21%" row in the line-items table footer, "incl. 21% VAT" captions on invoice and payout amounts) and is deliberately kept **outside** `campaignInvoiceTotals`: that function's `total` remains the settlement denominator used by `resolveBrandSideSettlement`, which recomputes the brand-invoice total from line items and platform fee and never reads the brand relation at all. A Dutch brand's VAT therefore cannot leak into what a creator is proportionally paid; every UI surface that needs the VAT-inclusive number adds it on top with `vatCents(campaignInvoiceTotals(...).total, brandVatTreatment)` rather than folding it into the shared total function.

## Release flow

`releasePayout({ payoutId })` (`src/features/payouts/release-payout.ts`) is the single entry point for both manual and automatic release - same gates, same FX/Transfer/self-billed-invoice sequence, same idempotency keys. It returns a tagged result (`released` / `already_released` / `deferred` / `ineligible` / `issuance_failed`); manual callers map that to an action return value or error, `reconcileCampaign` just moves on to the next payout.

- `source_transaction` is set on the Stripe Transfer only for card-paid brand invoices; ACH/SEPA-paid invoices settle later, so it's left unset and reconciled via webhook.
- If the brand-invoice `BalanceTransaction` isn't available yet, release defers rather than guessing at the conversion.
- Idempotency key is `payout-{payoutId}`, reused across every Stripe call in the flow so retries after a partial failure are safe.
- A Transfer created outside the app (by hand in the Stripe dashboard, e.g. to fund a payout from a different currency balance) is not linked automatically: the `transfer.*` webhook only matches on `metadata.payout_id`. `pnpm script:link-transfer <payoutId> <transferId>` attaches it, records the creator-side landed amount, tags the Transfer, issues the self-billed invoice and reconciles the campaign. Pass `--dry-run` to preview.
- `readCreatorSettlement` is the one place that inspects Stripe's post-conversion shape (expanded `destination_payment` + connected-account `BalanceTransaction`). Keeping that knowledge isolated there means a future locked-rate strategy slots in without touching the rest of the release flow.

## FX display estimates

The admin UI shows an estimated creator-currency payout using ECB mid-market rates from frankfurter.app, cached in the `FxRate` collection and lazily refreshed once per day on first access (`src/lib/fx.ts`, `convertCents`). This is display-only and never touches a money path - actual amounts always come back from Stripe. `convertCents` returns `null` on failure and the UI must hide the estimate rather than show a misleading value.

## Payout mode

`Creator.payoutMode` defaults to `"manual"`: releasable via admin action (per-payout, per-invoice, bulk) but never auto-released even once both gates pass. `"auto"` mode goes through the same `releasePayout`, but is driven by `reconcileCampaign` instead of an admin click.

Payout status (`released` / `pending` / `awaiting_payment`) is derived at render time from `stripeTransferId` and invoice-paid state - it is never stored as its own field.

## Webhooks

Two endpoints (platform account, Connect), each independently signature-verified. A verified event with no registered handler is acknowledged `200`, not rejected: once the signature checks out the event is authenticated, so a `400` buys no security, and Stripe retries any non-2xx delivery for ~3 days - rejecting unhandled-but-verified types would just pile up failed deliveries for nothing. Non-2xx is reserved for cases where a retry could actually succeed (bad/missing signature, missing webhook secret, a throwing handler).

Endpoint setup, subscribed event lists, and the Connect v2-vs-v1 rationale live in [`./stripe-connect.md`](./stripe-connect.md).

## Related docs

- [`./campaigns.md`](./campaigns.md) - status lifecycle, activation
- [`./self-billed-invoices.md`](./self-billed-invoices.md) - creator-side proof of expense issued per released payout
- [`./stripe-connect.md`](./stripe-connect.md) - Connect onboarding, webhook endpoint configuration
