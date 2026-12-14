# Self-Billed Creator Invoices

Related: [`billing.md`](./billing.md) (release flow that triggers issuance), [`stripe-connect.md`](./stripe-connect.md) (the connected account this issues against).

Each released creator payout issues a self-billed invoice via the Stripe Invoicing API on the creator's connected account. The creator is the supplier of record (issuer on Stripe); the customer is Eggflame's legal entity, sourced from the `Platform` row. Stripe assigns the invoice number per connected account and hosts the PDF.

This is deliberately decoupled from the brand-side `Invoice` model (how a brand pays the platform). The two have independent lifecycles, recipients, and field sets - a self-billed invoice is proof-of-expense for one payout, not a bill anyone sends to a brand.

## Creator agreement

Self-billing needs the creator's prior agreement. `Creator.selfBillingAgreedAt` has no database default. Onboarding step 2 shows the terms text and a checkbox, and `completeOnboardingAction` requires `selfBillingAccepted: true` (Zod literal). The action stamps `new Date()` on the server in the same transaction that saves the profile. The client never sends the date.

Creators onboarded before this step keep the timestamp they were given at creation. Payout eligibility (`creatorPayoutEligibility`) still refuses a creator with no timestamp ("Creator has not agreed to self-billing"), as before. Existing creators keep their stored timestamp, so nobody already onboarded is newly blocked. The admin creator page shows "Self-billing agreed <date>" or "Self-billing not agreed", so a gap is visible. The terms text is a placeholder until legal supplies the final copy.

## Failure recovery

When the Stripe Transfer succeeds but the invoice step fails, `Payout.selfBillingStatus` flips to `failed` and a `self_billing_failed` admin notification is emitted. The retry action (`src/features/self-billed-invoices/actions/admin-retry.ts`):

1. Asserts `selfBillingStatus === "failed"` AND `stripeTransferId` is set, so the Transfer is never re-run. It refuses a transfer that Stripe fully reversed: the creator kept nothing, so no self-billed invoice is due. A partly reversed transfer can still be retried. `isSelfBillingRetryable` in `src/features/payouts/transfer-state.ts` holds the same rule for every admin surface that offers Retry.
2. Delegates to `issueForPayout` (`src/features/self-billed-invoices/issue-for-payout.ts`). This is double-click safe: idempotency keys are derived from `payoutId` (issuance steps) and `creatorId` (buyer customer), so a repeated call replays cached Stripe successes and resumes at the first step that never reached Stripe, rather than re-executing everything.

Two payout fields keep a retry equal to the first try:

- **Creator settlement.** A payout can hold a `stripeTransferId` without `creatorCurrencyAmount` / `creatorCurrency` (a webhook linked the transfer first, or the app crashed before the release flow wrote them). Every issuance, first try or retry, re-reads the transfer from Stripe with `destination_payment` expanded (`readCreatorSettlement`), writes both fields on the payout, then issues. If Stripe cannot give the settlement, issuance fails with that reason and the payout stays `failed` and retryable.
- **VAT treatment override.** `Payout.vatTreatmentOverride` holds a treatment forced at link time (the admin "amount includes VAT" flag, or `--nl-vat` in `script:link-transfer`). The claim writes it together with the transfer. Every issuance for the payout uses it instead of deriving the treatment; an explicit treatment passed by the caller wins. Without an override the treatment is derived as before. Releasing a failed claim clears it. A changed treatment on a retry would change the invoice params and clash with the cached Stripe idempotency keys.

Code comments in `admin-retry.ts` link back to this heading by name - keep it exactly "Failure recovery" if this file moves again.

## Draft first (scripts only)

The issue flow is two halves (`src/features/self-billed-invoices/issue.ts`): `createSelfBilledInvoiceDraft` creates the draft Stripe invoice, attaches the invoice item to it and persists the `SelfBilledInvoice` row with `stripeInvoiceStatus = "draft"` (no number, no links yet); `finalizeSelfBilledInvoiceDraft` finalizes it, marks it paid out of band and fills in the number, status, hosted URL, PDF and paid date. `issueSelfBilledInvoice` runs both, and resumes a persisted draft instead of creating a second one.

The admin UI always runs both. The scripts can stop in between so an invoice can be reviewed on the connected account before it gets a number:

1. `pnpm script:link-transfer <payoutId> <tr_...> [--nl-vat] --draft` links the transfer and stops at the draft. The payout keeps `selfBillingStatus = "pending"`; the payout detail page shows the invoice card with a draft badge.
2. Review the draft under the connected account's Invoices tab in the Stripe dashboard. A wrong draft can be deleted there; delete the `SelfBilledInvoice` row too before re-running the link step, which then creates a fresh draft.
3. `pnpm script:finalize-self-billed <payoutId> [--dry-run]` finalizes and pays it, flips the payout to `issued` and tags the transfer, exactly what the single-shot path does after its draft step.

`auto_advance` is off on every self-billed invoice, so Stripe never finalizes a draft on its own.

## Stripe API gotchas

These are the parts that aren't obvious from reading the Stripe docs in isolation:

- `issuer: { type: "self" }` on `invoices.create` sets the self-billing posture.
- `paid_out_of_band: true` on the pay step, since the money already moved via the platform-to-creator Transfer, not through this invoice.
- **Do not set `on_behalf_of`.** The call already runs with the `Stripe-Account` header set to the connected account. Setting `on_behalf_of` to that same account makes Stripe reject the request: "The 'on_behalf_of' param cannot be set to your own account."
- **Create the draft first, then attach the item.** Every creator's payouts share one buyer customer on the connected account. A floating pending item is swept into the next invoice that includes pending items, so two payouts for one creator, overlapping or retried after a partial failure, merged onto one invoice and left the other at zero. `invoices.create` sets `pending_invoice_items_behavior: "exclude"` (also the API default for standalone invoices, set explicitly), then `invoiceItems.create` passes `invoice: <draftId>`. Never create a floating pending item. `tests/contract/self-billed-isolation.contract.test.ts` pins this.
- Retry order: the draft key `payout-<id>-invoice` replays the same draft, then the item key `payout-<id>-invoice-item` replays the same item on it. The `SelfBilledInvoice.stripeInvoiceAmount` of a draft is the line amount, because the draft is persisted after the item is attached and the creator's invoice total always equals the landed amount.
- The pay step is skipped when the finalized invoice is already `paid` (Stripe's own behavior for zero-amount invoices), to avoid a hard "Invoice is already paid" error.
- The invoice is issued in the creator's settlement currency: whatever actually landed on the connected account per the Transfer's expanded `destination_payment`, not the campaign or brand currency.

See `src/features/self-billed-invoices/stripe.ts` for the wrapper calls this all lives in.

## VAT treatment

Every self-billed invoice carries one `VatTreatment` (`src/features/self-billed-invoices/vat-treatment.ts`), stamped on the Stripe invoice as `metadata.vat_treatment`. It decides the footer and whether the line item carries a tax rate.

`deriveVatTreatment` trims and uppercases `taxCountry` before any comparison, so `nl` and ` NL ` count as `NL`. It derives it from the creator's `taxIdTypes` and `taxCountry`, both denormalized onto `Creator` from the connected account's identity every time `handleAccountUpdated` runs (see [`stripe-connect.md`](./stripe-connect.md)). `taxIdTypes` holds every `type` from `business_details.id_numbers` followed by every `type` from `individual.id_numbers`, in that order - for a Dutch company this is typically `["nl_kvk", "nl_vat"]`, the chamber-of-commerce number and the VAT registration side by side. A creator counts as VAT-registered when at least one entry matches the `${country}_vat` suffix pattern Stripe uses across its business id number types (`VatIdNumberType`).

- **`nl_vat`**, when the creator is VAT-registered and `taxCountry` is `NL`: the self-billing statement alone, and 21% BTW included in the landed amount. The line posts the full landed amount with the inclusive tax rate, so the invoice total always equals the Transfer to the cent. See "NL VAT rounding" below.
- **`nl_vat_inclusive`**, only reachable when linking a dashboard-created transfer: the "Amount includes 21% VAT" checkbox on the payout detail page (shown only for `nl_vat` creators) or `pnpm script:link-transfer <payoutId> <tr_...> --nl-vat`. The same invoice as `nl_vat`, with its own `metadata.vat_treatment` value to mark a forced treatment. Same self-billing-only footer.
- **`reverse_charge`**, when the creator is VAT-registered and `taxCountry` is an EU member state other than `NL`: the self-billing statement plus the reverse charge statement, no tax line.
- **`none`**, for everyone else - individuals, non-EU creators, and EU businesses without a VAT registration: the self-billing statement alone, no tax line.

Both NL treatments resolve the inclusive tax rate through `ensureNlVatTaxRate`, which finds the rate by the `role: nl_vat` metadata the app stamps on creation, creating it on first use keyed `creator-<id>-nl-vat-tax-rate`. Older invoices used an exclusive rate (`role: nl_vat_exclusive`); those rates stay on the connected accounts but are no longer used. Tax rates are always created by the app through the API, never in the Stripe dashboard.

`issueSelfBilledInvoice` accepts a `vatTreatment` override, used by the transfer link step to force `nl_vat_inclusive`. The script's `--nl-vat` forces it regardless of what's on file for the creator; the admin page offers it only for `nl_vat` creators.

### NL VAT rounding

The Transfer is the agreed gross and never changes. The invoice takes the VAT out of it: Stripe computes VAT as `round(gross x 21/121)` and net is gross minus VAT. Belastingdienst allows this backward calculation from a VAT-inclusive price.

Why not 21% on top of a net: with exclusive VAT, adding one cent to the net raises the total by one or two cents, so about 17% of gross amounts (EUR 100.00 among them) have no net at all that lands on them. Cross-currency payouts land on arbitrary amounts and hit this gap.

For a same-currency payout, where the gross was built as `net + round(net x 21%)`, the inclusive split returns that same net and VAT, so those invoices do not change.

NL VAT invoices set `rendering.amount_tax_display: "exclude_tax"`, so the PDF prints line amounts without VAT, then the 21% VAT amount and the total. Dutch law requires the amount excluding VAT on the invoice.

Rollout: the switch from exclusive to inclusive changes the params of the `payout-<id>-invoice-item` and `payout-<id>-invoice` calls under the same idempotency keys. Stripe rejects a reused key with new params for 24 hours. Before you deploy, check that no NL VAT payout has `selfBillingStatus = "failed"` from the last 24 hours. Do not change the keys to work around it.

Rollout of draft-first: `payout-<id>-invoice` now sends `exclude` instead of `include`, and `payout-<id>-invoice-item` now sends `invoice`. Same 24 hour rule: a payout that failed between the old item and the old draft call in the last 24 hours gets a key conflict on retry. Check for those before you deploy.

After a change to what gets denormalized from the account's identity, `pnpm script:resync-creators [--dry-run]` re-derives `taxIdTypes` and `taxCountry` for every creator with a Stripe account, the same way a live webhook would.

The line item description is prefixed with the campaign's `referenceId`, falling back to the campaign id when no reference is set, so the bracket prefix (`[<ref>] <description>`) is never empty.

`SelfBilledInvoice.stripeInvoiceTax` mirrors the finalized invoice's summed `total_taxes` amount, via `stripeInvoiceTaxCents` (`src/lib/stripe.ts`). Null means not finalized yet, only ever written that way by `createSelfBilledInvoiceDraft`; a finalized invoice always gets a number, 0 for a treatment with no tax line (reverse charge, none). The admin payout detail page shows the Net, VAT and Total rows only when the tax amount is greater than zero. The same helper is meant to back the equivalent field on brand invoices.

## Idempotency design

- Issuance calls (`invoiceItems.create`, `invoices.create`, `finalizeInvoice`, `pay`) are keyed `payout-<id>-<step>`.
- The buyer-customer create is keyed `creator-<id>-buyer-customer` (per-creator, not per-payout, since the buyer customer is shared across a creator's payouts).
- A retry with the same `payoutId` replays cached successes step-by-step and resumes at the first step that never reached Stripe. Stripe does not cache transient failures (5xx, network errors) - those re-execute naturally on retry.
- The one hostile case is a cached 4xx from before the underlying data was fixed. This is defused two ways: `ensurePlatformBuyerCustomer` refreshes the cached customer's email on every call, and `issueForPayout`'s precondition checks reject missing platform/creator data before any Stripe call runs.
- Persistence-layer idempotency comes from the unique `SelfBilledInvoice.payoutId` - one row per payout, guaranteed at the database level. A release that loses the insert reports `already_released`. It does not mark the payout failed or alert admins.
- One issuance at a time per payout (`#1048`). Two releases of one payout can overlap, for example an admin click and the `balance.available` sweep. The unique row alone does not stop both from finalizing the same draft: the second finalize gets "already finalized" (or `idempotency_key_in_use` while the first is in flight) and would mark an issued payout failed. So `issueForPayout`, `draftForPayout` and `finalizeForPayout` first claim `Payout.selfBillingStartedAt` with one `updateMany` guarded on no fresh claim, and clear only their own claim on every exit. A call that finds the claim taken throws `SelfBillingInFlightError` and calls no Stripe: a release reports `already_released`, the retry action refuses with "The self-billed invoice is already being issued. Try again in a moment.", and a transfer link keeps the link and leaves the issuance to the call that holds the claim. Only the holder can mark the payout failed. A claim older than 10 minutes counts as abandoned.

## Buyer customer

`ensurePlatformBuyerCustomer` (`src/features/creators/buyer-customer.ts`) lazily creates the connected-account Stripe `Customer` representing Eggflame-the-platform as the buyer, using the platform's legal name, address, and tax id from the `Platform` row. The result is cached on `Creator.stripeBuyerCustomerId`. On every subsequent call it refreshes the customer's email, since cached customers may pre-date the `contactEmail` requirement below.

**Prerequisite:** `Platform.contactEmail` must be set. Stripe rejects `invoices.create` with `collection_method: send_invoice` if the buyer customer has no email. Configure it in Admin -> Settings.

## Policy decisions

Dated domain decisions that govern creator self-billing and VAT treatment:

- **2026-04-29 — Individual creators accepted at 0% VAT:** Creators without a business or tax ID are accepted as individuals and receive `none` VAT treatment (no tax added).
- **2026-04-29 — Explicit self-billing agreement during onboarding:** Creators must accept self-billing terms during onboarding giving Eggflame permission to issue invoices on their behalf (`#590`).
- **2026-05-28 — Three-tier creator VAT:** Dutch VAT-registered businesses receive 21% NL VAT, non-Dutch EU VAT-registered businesses receive reverse charge (`0%`), and individuals or non-EU creators receive no tax.
- **2026-09-16 — Creator line-item amounts are negotiated ex-VAT:** Dutch 21% VAT is added on top of the agreed line-item amount rather than subtracted from it, except when manually linking an existing transfer with the VAT-inclusive flag (`nl_vat_inclusive`).
- **2026-12-03 — VAT treatment evaluated at payout release:** Creator VAT treatment is derived from the creator's current Stripe account state at payout release time rather than snapshotted at campaign activation.
- **2026-12-03 — No separate KOR exemption toggle:** Dutch VAT-registered creators follow the standard `nl_vat` treatment without a separate KOR toggle in the app.

## What you'll see on the connected account in Stripe

Under the connected account's Payments tab, after a successful issuance:

- A **Succeeded** row tagged "Paid out of band" (`Out of band payment for invoice <number>`) - this is the invoice's ledger entry. No real money moves here; it only proves the invoice is marked paid.
- A separate **Succeeded** row with the platform's `acct_…` and a `py_…` reference - this is the actual Transfer that moved real money, produced by the payout-release step, not the invoicing step.
- Occasionally a **Canceled** row - cosmetic residue from a prior issuance attempt that failed mid-flow. No money moved; safe to ignore.

Under the Invoices tab there's one paid invoice per payout, numbered sequentially per connected account.
