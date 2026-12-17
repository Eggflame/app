# Billing

Two independent halves that share no entities and no money, linked only by `campaignId`:

- **Invoices** (brand pays Eggflame): a thin mapping to a Stripe Invoice on the platform account.
- **Payouts** (Eggflame pays creators): a thin mapping to Stripe Transfers, plus a creator-side self-billed invoice (see [`./self-billed-invoices.md`](./self-billed-invoices.md)).

A campaign's `Invoice` row exists from the moment its draft is created (a void-revert or a replacement invoice adds another, keeping the voided one as history) and produces N `Payout` rows (one per creator-linked line item) at activation. The brand paying does not automatically move money to creators - release is gated separately. See [`./campaigns.md`](./campaigns.md) for the campaign status lifecycle.

Creators follow this in the creator app (`/creator`). Each line item shows Pending until its deliverable is approved, Processing once approved but not yet transferred, and Paid with the transfer date once a Transfer exists (`deriveWorkStatus` in `src/features/creator-app/work-status.ts`). Draft and cancelled campaigns are hidden, and Processing never shows a reason or an expected date. Released payouts list the self-billed invoice PDF when Stripe has produced it.

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create draft campaign
    App->>Stripe: Create draft Invoice + item
    App->>App: Store Invoice (status draft)

    Admin->>App: Activate campaign
    App->>Stripe: Finalize and send Invoice
    App->>App: Store Invoice (status open) + pending Payout rows

    note over Admin,Stripe: Gate 1 (deliverable approved) + Gate 2 (invoice paid), either order

    Admin->>App: Approve deliverable(s)
    Brand->>Stripe: Pay hosted invoice
    Stripe->>App: webhook: invoice.paid

    note over App: reconcileCampaign re-reads state, releases ready auto-mode payouts

    App->>Stripe: Transfer to creator + self-billed invoice
    App->>App: Complete campaign once all deliverables approved + invoice paid
```

## Invoice retry

An active campaign with no brand invoice gets one through the retry action. Two retries at once must not both create one, because Stripe would send both and bill the brand twice (`#909`). The draft create carries no idempotency key (see [`./campaigns.md`](./campaigns.md#activation-activatecampaign-srcfeaturescampaignsactivatets)), so the lock is a claim in the database: the retry claims `Campaign.invoiceWriteStartedAt` with one `updateMany` guarded on a non-draft status and no fresh claim, and only then checks that the campaign has no invoice. A retry that finds the claim taken is refused with "The brand invoice is already being issued. Try again in a moment." and calls no Stripe. The retry clears its own claim on every exit, and a claim older than 10 minutes counts as abandoned.

A draft row does not count as an invoice: a finalize that Stripe refused leaves the draft, and the next retry finalizes and sends that same draft (`#904`). The retry first reads a draft row's invoice from Stripe and mirrors it, so a draft that Stripe already finalized is refused like any open, paid or void invoice and is not finalized or sent again. Each attempt sets a new due date, so its due-date, finalize and send calls are keyed on the attempt: `invoice-<invoiceId>-finalize-<claim time in ms>` plus `-due-date`, `-finalize` and `-send`. One key for every attempt would make Stripe refuse the new due date with `idempotency_error`, or replay an earlier refusal, for 24 hours. A new key is safe here because Stripe finalizes only a draft. Activation keys the same calls on its own claim.

## Release gates

A payout is releasable once **both** hold, in either order:

1. Deliverable approved (see [`./campaigns.md`](./campaigns.md)) - unapproval is forbidden once a payout transfer was attempted for that line item (`transferAttemptedAt` or a transfer id), because money may have moved. A refused attempt counts too. Right before the attempt, `releasePayout` claims the approval on the deliverable (`releaseClaimedAt`), and a claimed deliverable cannot be unapproved. The claim and the unapproval are conditional updates of the same document, so only one of them wins.
2. Brand invoice paid (the campaign's latest `Invoice` has status `paid`).

A cancelled or archived campaign blocks release whatever the gates say. `releasePayout` checks the lock and the paid invoice itself, so manual, bulk and automatic releases all refuse the same way: `ineligible` with the lock message, or `deferred` while the invoice is unpaid. No Transfer is created.

### Release before the invoice is paid

An admin can skip gate 2 for one payout. The "Release anyway" action is on the campaign settlement row and on the payout page, and a confirm dialog warns that the brand invoice is not paid and that the payout comes out of the platform's Stripe balance, which can hold funds from other campaigns' invoices.

- Only the confirmed single release passes `allowUnpaidInvoice` to `releasePayout`. Bulk release, auto-release, `invoice.paid` and the `balance.available` sweep never pass it, so they still wait for a paid invoice. `src/features/payouts/unpaid-invoice-override.test.ts` pins the list of files that may name the flag.
- The override accepts an `open` invoice only. A draft, void, uncollectible or missing invoice is still refused, and so is every other gate: the campaign lock, the approved deliverable and the creator checks.
- The Transfer is the normal one: same amount, same Transfer idempotency key rule (see [Release flow](#release-flow)), no `source_transaction`, because there is no charge yet. A short balance gives the same `deferred` shortfall result and the payout stays releasable. A later normal release adds `source_transaction`, which Stripe accepts only on a new key, so the refusal must step the key first.
- For a brand currency the balance does not hold (for example GBP), the received amount is unknown until the brand pays. The action is not offered, and the server returns `deferred`.
- The campaign still completes only after the invoice is paid.

Creators are paid as soon as the platform's Stripe balance can cover the payout, even if this brand's own payment hasn't settled yet - pooled-fund fronting is accepted. `invoice.paid` still stores `Invoice.fundsAvailableAt` from the charge's platform `BalanceTransaction.available_on`, but it's informational only and no longer gates release. If the platform balance is genuinely short, Stripe's Transfer call itself rejects with `balance_insufficient`; `releasePayout` turns that into a `deferred` result with a shortfall message (current balance, amount short) rather than a generic failure, and the payout stays releasable. Admin then chooses to top up the Stripe balance or wait for this invoice's funds to land, both of which land back at the same release action once the balance is sufficient.

Completion is not a separate gate - `isCampaignComplete` is the rollup of these two facts across every line item, plus a third: every payout on the campaign has a Stripe transfer id. A campaign with no deliverables never auto-completes, and neither does one with a manual-mode payout still sitting unreleased. `releasePayout` returns a `deferred` result (not an error) when a gate isn't met yet, so a premature trigger is a no-op that a later trigger retries safely.

### `reconcileCampaign` coordinator

Because approval, payment, and release can land in any order, `reconcileCampaign` (`src/features/campaigns/reconcile.ts`) re-reads campaign/deliverable/invoice/payout state fresh on every call rather than trusting the event that fired it, and is invoked after every event that can move that state: deliverable approval, the `invoice.paid` webhook, the `balance.available` webhook, a manual single or bulk payout release, and unarchive (Undo archive included). This is what makes approve-then-pay and pay-then-approve converge to the same end state, and what lets a manual release complete the campaign on its own. It skips any payout that already has a `stripeTransferId`, so redelivery of a webhook or a re-approval never double-pays. A release made earlier in the same call is counted immediately, so the last payout to release also completes the campaign in that pass. The `balance.available` trigger re-runs reconciliation for every campaign that is not cancelled or archived and holds an unreleased auto-mode payout on a paid invoice, with no funds-available date filter, so a balance top-up releases every payout it now covers.

The two webhook triggers run `reconcileCampaign` after the reply (`afterReply`, `src/lib/after-reply.ts`, which uses `after` from `next/server`), so a campaign with many payouts cannot hold the reply past Stripe's timeout. The rule:

- Before the reply, the webhook stores what Stripe changed: `invoice.paid` syncs the invoice and stores its funds date. A failure there answers 500, and Stripe retries.
- After the reply, the releases run through the same gate and the same idempotency keys. A failure there is logged and answers nothing to Stripe. In the `balance.available` sweep, a campaign that fails is logged and the sweep goes on with the next campaign. The payout stays unreleased, and the next trigger releases it: a `balance.available` sweep, an approval, an admin release or an unarchive. A release whose Transfer create had an unknown outcome retries on the same key, or adopts the Transfer through `transferAttemptedAt`, so the retry never transfers twice.
- Work after the reply is best effort. A server that stops before the work ends loses it, and the next trigger repeats it.
- The production service runs with `--no-cpu-throttling` (`.github/workflows/production.yaml`), so the work after the reply keeps its CPU. With throttled CPU, Cloud Run gives an instance almost no CPU outside a request, and the releases would stall until the next request arrives.

## Brand currency

- `Brand.currency` is the negotiation source of truth. Stripe's `Customer.currency` is read-only downstream and locks automatically the first time an invoice in that currency is finalized.
- We write the negotiated currency to the Stripe Customer's `metadata.currency` at creation so it round-trips to the Stripe dashboard (no reverse webhook sync exists for this).
- `Brand.currency` stays editable until any of the brand's invoices is finalized; enforced server-side (`isBrandCurrencyLocked` in `src/features/brands/db.ts`), not just a disabled form field.
- Campaign `referenceId`, when set, is mirrored onto the invoice as the "Reference Number" custom field on every draft sync (re-derived each time, so a later edit is picked up on the next save) and rendered as a visible Stripe `custom_fields` entry on the hosted invoice page and PDF (`src/features/invoices/stripe.ts`). It is not written to invoice metadata.

## Invoice finalization

A campaign's Stripe invoice is created up front, in status `draft`, by the ensure-draft-invoice routine (`ensureDraftInvoice`, see [`./campaigns.md`](./campaigns.md)) the moment the campaign is created, duplicated, or its brand is switched; every later draft save that touches name, reference, line items, platform fee or brand re-syncs that same draft before the campaign row is written. The draft holds exactly one invoice item at all times: amount equal to `campaignInvoiceTotals` (line items and platform fee), description the campaign name; a zero total is mirrored as a zero-amount item, so an empty draft still has a Stripe counterpart. Line items are not itemized on the Stripe invoice, only that one rolled-up amount.

A draft has `auto_advance` off, on create and on every sync. With it on, Stripe finalizes a one-off draft by itself one hour after creation (checked in test mode on API `2026-03-25.dahlia`), and the campaign is still a draft in the app. Finalization turns `auto_advance` on, because Stripe sends no payment reminders without it.

Activation runs the routine once more, then finalizes and sends the existing draft: same Stripe invoice id, no new invoice created. The local `Invoice` row moves `draft` to `open` in place. Due date is set from the brand's payment terms right before finalizing, since terms should count from when the brand is actually billed. Brands pay on the Stripe-hosted invoice page (`invoice.hosted_invoice_url`). The brand app links to it with a Pay invoice button on each open invoice. Payment never runs inside the app.

## Extra invoice recipients

Stripe emails each invoice only to the brand's billing email, and the Stripe API cannot add recipients. So Eggflame sends its own invoice email to the extra addresses in `Brand.invoiceRecipients`. Stripe still sends its own email to the billing email.

- **Who edits them:** admins in the brand overview form, brand users in the brand app billing settings. A brand user edits only their own brand. The list is stored trimmed, lowercased and without duplicates. The form refuses an invalid address, the billing email itself, and more than 10 addresses. A save that leaves the field out keeps the stored list.
- **Never in Stripe:** the recipients live only in the database. Eggflame never writes them to the Stripe customer, because `customer.updated` copies the customer email back into `Brand.billingEmail`.
- **Trigger:** the `invoice.sent` webhook (`handleInvoiceSent`), after the invoice is synced. A replacement invoice also sends right after its row is written, because its `invoice.sent` can arrive before the row exists. Only an `open` or `paid` invoice with a hosted invoice URL sends. The email links to the hosted invoice page and the PDF.
- **Once per invoice and address:** before each send, Eggflame claims the pair in `InvoiceRecipientEmail`. A unique index on invoice and address makes the claim atomic, so a redelivered or concurrent `invoice.sent` sends nothing twice. A replacement invoice is a new invoice, so it sends its own email. The release task `0003-invoice-recipient-email-index` creates the index on production and the devserver.
- **Failure:** a failed send is logged with the invoice id, never the address, and its claim is deleted. The webhook answers 200, so Stripe does not redeliver: that address gets the email only when Stripe sends `invoice.sent` again, for example when an admin resends the invoice in the Stripe dashboard. The other addresses still get the email, and the webhook still answers 200. A crash between the claim and the send loses that one email: the rule is at most once.
- An address that has become the billing email since it was saved is skipped.

## Amount units

Every amount is stored and sent to Stripe in integer cents, typed `Cents`. A person types and reads major units, typed `Major`: the money input and its form controller take and give only `Major`, the campaign form schemas give `Major`, `parseMajor` reads the typed text, and `formMajor` reads a form field that may be empty. `toCents` and `toMajor` in `src/lib/money.ts` are the crossing, and neither takes a value already in its own unit. The amount limit (`MAX_AMOUNT_CENTS`) is compared in cents before any Stripe call. An amount read from the database or from Stripe is already cents: `asCents` marks it where it is read, and a lint rule allows it only on a field read, such as `asCents(row.amount)`. Every hand-written input type with a money field takes `Cents`; `storedTransferFacts`, `storedInvoiceAdjustments` and `storedInvoiceLine` mark the money fields of a database row for the payout and invoice checks. A computed amount stays cents through `sumCents`, `subtractCents`, `splitCents` (rounded down), `roundedShareCents` (rounded half up, for VAT and the percentage fee), `ratioShareCents` (the platform fee spread over payouts, which divides first) and `convertCents` (a currency conversion at a rate, rounded half up). Each takes and returns cents. `toMajor` and the currency formatter take only cents. The types change no runtime value.

## Settlement math

The platform balance holds funds in whatever settlement currencies Stripe supports for the account (today EUR and USD). When the brand invoice currency matches a held settlement currency, funds settle without conversion and the creator Transfer is created in that **same currency** - no platform-side FX hop. For an unmatched currency (e.g. GBP), Stripe converts to EUR on the platform balance and the Transfer is created in EUR; the realised conversion is read back from the platform-side `BalanceTransaction`, never recomputed locally.

There is **no rate lock**: the estimate shown to the creator at campaign-creation time is display-only and non-binding, and the creator's landed amount floats with Stripe's spot conversion at transfer time.

The platform fee can be set as a percentage of the line-item subtotal (`Campaign.platformFeePercent`, defaulting to 25% and recomputed as line items change) or as a flat cents amount (`Campaign.platformFeeAmount`). At release time the received amount is split proportionally against the **full brand-invoice total** (line items + platform fee), so the fee's share of any conversion loss/gain stays with Eggflame rather than the creator: `floor(received * lineItemBrandAmount / brandInvoiceTotal)`. Each payout rounds down; the leftover cents stay on the platform balance.

Creator VAT is not part of that total, but it is part of `lineItemBrandAmount`. Eggflame pays it to the creator on top of the line amount and reclaims it from the tax authority. Under matched-currency settlement `received == brandInvoiceTotal`, so the payout is the exact line amount plus creator VAT. When creator VAT is larger than the platform fee, the payouts of a campaign add up to more than the brand paid, and the difference comes from the platform balance.

The admin home queue and balance rows (`getPendingPayoutsSummary`) sum each pending payout at its gross transfer amount, line amount plus creator VAT, so the shortfall check matches what the Transfers take from the Stripe balance. Payouts of cancelled and archived campaigns are left out, since they cannot be released. The Outstanding invoices total (`summarizeOutstandingInvoices`) never includes draft invoices: Stripe fills `amount_due` on a draft as soon as an item is added.

The brand invoice total is computed by `campaignInvoiceTotals` (`src/features/campaigns/invoice-totals.ts`): sum of line-item amounts plus the resolved platform fee (`platformFeeCents` in `src/features/campaigns/platform-fee.ts`). Creator VAT is not billed to the brand. Campaign activation, brand-side settlement resolution, and every admin totals display call this one function rather than recomputing the sum locally.

For a converted-currency invoice (e.g. GBP), the received amount is the charge's balance transaction in the settlement currency, and it includes any brand VAT Stripe added. Before the split, `netReceivedCents` scales it to `floor(received * invoice.total_excluding_tax / invoice.total)`, using the Stripe invoice's own totals, so creators never share VAT collected for the tax authority. An invoice without tax is unchanged, and matched-currency invoices already split the net total. Per the 2026-12-03 decision, Dutch brands are billed in EUR only, so this guards historic and edge cases.

The math lives in [`src/features/payouts/settlement-math.ts`](../../src/features/payouts/settlement-math.ts) (`netReceivedCents`, `proportionalSplit`) and [`settlement.ts`](../../src/features/payouts/settlement.ts) (denominator and currency resolution).

## Brand VAT

`deriveBrandVatTreatment` (`src/features/brands/vat-treatment.ts`) reads `Brand.billingAddress.country` (trimmed, case-insensitive) and returns one of three cases:

- `"nl_vat"`: the Netherlands. 21% NL VAT (below).
- `"reverse_charge"`: any other EU member state (`isEuTaxCountry`). 0% VAT, no tax rate on the invoice. Stripe customers of this brand get `tax_exempt: "reverse"`; every other brand gets `"none"`. Both brand create and every billing sync set it from the address. The draft invoice `footer` reads "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient." plus "Customer VAT ID: <`Brand.taxId`>". Each draft sync re-sets or clears the footer.
- `"none"`: non-EU country or no address. No tax.

A `reverse_charge` brand needs a valid EU VAT ID (`hasValidEuVatId`: two-letter prefix plus 2-12 letters or digits, spaces, dots and dashes ignored; no VIES lookup). `issueCampaignInvoice` checks it after the draft sync and before the Stripe finalize call, so activation and the invoice retry action both refuse with a message that points to the brand's billing settings. Draft saves stay allowed without a VAT ID.

For a Dutch brand, the ensure-draft-invoice routine resolves the platform's shared NL VAT tax rate (`ensureNlVatTaxRate`, idempotency key `platform-nl-vat-tax-rate`, `inclusive: false`) and passes it to Stripe as the invoice's `default_tax_rates` on every sync, re-derived from `Brand.billingAddress` each time so a later address change is picked up on the next draft save, not just at activation. Stripe computes the tax at finalization; the amount is read back via `stripeInvoiceTaxCents` and mirrored onto `Invoice.stripeInvoiceTax`.

A brand user can edit the billing email, address and tax ID in the brand app. The save syncs the Stripe customer the same way the admin form does, then writes the brand row. It does not re-sync draft invoices. A change to the brand's VAT country takes effect on the next draft save or at activation.

Brand VAT sits outside `campaignInvoiceTotals`: that function's `total` is the settlement denominator used by `resolveBrandSideSettlement`, and is unaffected by brand VAT.

## Release flow

`releasePayout({ payoutId })` (`src/features/payouts/release-payout.ts`) is the single entry point for both manual and automatic release - same gates (except the confirmed override above), same FX/Transfer/self-billed-invoice sequence, same idempotency keys. It returns a tagged result (`released` / `already_released` / `deferred` / `ineligible` / `issuance_failed`); manual callers map that to an action return value or error, `reconcileCampaign` just moves on to the next payout.

- `source_transaction` is set on the Stripe Transfer only for card-paid brand invoices; ACH/SEPA-paid invoices settle later, so it's left unset and reconciled via webhook.
- A card-paid payout is tied to the charge only while the released Transfers of the campaign plus this one stay within the charge amount in its settlement currency (the balance transaction amount). Stripe refuses a tied Transfer above that sum. When creator VAT exceeds the platform fee, the last payouts cross the line. They are sent without `source_transaction` and paid from the platform balance. The released total counts every released Transfer of the campaign in that currency, tied or not, so the check errs towards the platform balance.
- Stripe's refusal "Transfers using this transaction as a source must not exceed the source amount" proves no Transfer exists. It follows the key rule below, like every refusal. The retry recomputes the sum and sends the payout untied. Stripe has no error code for it, so it is matched by that message on a `StripeInvalidRequestError`, only to pick the admin message.
- If the brand-invoice `BalanceTransaction` isn't available yet, release defers rather than guessing at the conversion.
- The Transfer idempotency key is `payout-{payoutId}` for the first attempt. Stripe keeps the outcome of a key for 24 hours and replays it, and that includes a refusal: the same key gets the refusal again (`idempotent-replayed: true`), also after the cause is fixed, and the same key with other parameters gets `idempotency_error`. Checked in test mode on API `2026-03-25.dahlia`. So the key follows one rule:
  - A refusal moves the key when Stripe answers with HTTP status 400, 402, 403 or 404 and an error type of `StripeInvalidRequestError`, `StripeCardError` or `StripePermissionError`, except `idempotency_error` and `idempotency_key_in_use`. Such an answer states that no Transfer exists. `isDeterministicRefusal` (`src/features/payouts/transfer-refusal.ts`) holds the rule. `Payout.transferRefusals` counts these refusals, and attempt `n` after a refusal uses `payout-{payoutId}-retry-{n}`.
  - Every other outcome keeps the key: a connection error, a timeout, a 5xx (`StripeAPIError`), a 429, a 409, `idempotency_key_in_use`, `idempotency_error`, an error without an HTTP status and anything unknown. The Transfer may exist, so the retry must reach the same key and get the stored result.
  - A 5xx keeps the key too, and Stripe stores it: per [Stripe's idempotency docs](https://docs.stripe.com/api/idempotent_requests), a request that started executing saves its result on the key, "including 500 errors", for at least 24 hours. Not yet observed in test mode, because test mode has no way to force a 500 (`#900`). So a retry on that key gets the same 500 with `idempotent-replayed: true` until Stripe forgets the key. The release then returns `deferred` with "The transfer is waiting for Stripe" and the time after which a retry can succeed: 24 hours after `Payout.transferKeyUsedAt`, the first use of the current key. `isReplayedServerError` and `transferKeyExpiresAfter` (`src/features/payouts/transfer-refusal.ts`) hold the rule. The release writes `transferKeyUsedAt` right before the Stripe call while it is empty, and a refusal that moves the key clears it. Without it the time falls back to `transferAttemptedAt` while the key never moved, else to now. The message says "after", because Stripe keeps a key at least 24 hours, not exactly. The key never moves on a 5xx: the Transfer may exist. The `transferAttemptedAt` lookup below runs before every retry, so a Transfer that the 500 left behind is adopted, and a retry after the key expired sends one Transfer.
  - `balance_insufficient` (result `deferred`, with the balance shortfall message) and the source-amount refusal above are cases of the first bullet with their own admin message. Any other refusal returns `transfer_failed` with Stripe's message, and the payout stays releasable on the next key.
  - The count moves one step only from the value the release read (missing and `null` both mean zero). Two releases refused on the same key move it once.
  - A new key exists only after Stripe stored a refusal under the previous one. So for one payout at most one key can create a Transfer within 24 hours, also when an admin click and the `balance.available` sweep overlap. A release that still holds an old key gets the replayed refusal.
  - Why not a new key per attempt: a retry after an unknown outcome could then send a second Transfer.
- The key cannot protect a retry after 24 hours. `Payout.transferAttemptedAt` holds the time of the first Transfer create. It is written right before the Stripe call, only while empty. When a release starts with it set and no `stripeTransferId`, a Transfer may exist that never reached the database (the write failed and the `transfer.*` webhook was missed). `findTransferForPayout` then lists the Transfers to the creator's connected account created since one day before that time (all pages) and matches `metadata.payout_id` (every Transfer the app creates carries it). A fully reversed match is ignored. A match is recorded through the normal path (creator-side landed amount included) and the release goes on with the self-billed invoice. No new Transfer is created. Without a match the release creates one as usual. If the lookup fails, the release fails and creates nothing. The in-app void and cancellation run the same lookup before they touch Stripe or delete payouts: a found Transfer is linked and the void or cancel is refused, a failed lookup refuses too (`linkUnrecordedTransfers`). Void-revert and cancel cleanup never delete a payout that has `transferAttemptedAt`, so a later activation reuses the payout and its release retry can still adopt the Transfer. See [`./campaigns.md`](./campaigns.md#void-revert). The lookup takes the Stripe client as a parameter, so the contract test can inject its own.
- Refund and credit gate: while the campaign's brand invoice has `amountRefunded > 0` or `amountCredited > 0`, every unreleased payout on the campaign is ineligible for automatic and manual release, "Release anyway" included. The reason is "The brand invoice was refunded or credited. Review the campaign before releasing payouts." Released payouts are untouched (see the 2026-12-03 decision below). `releasablePayoutGate` and `releasePayout` both enforce it.
- A reversed transfer: a payout whose `transferAmountReversed` reaches `stripeTransferAmount` shows as "Reversed" (partial: "Partly reversed") and no longer counts as released for `hasReleasedPayoutForCampaign`, `voidRevertCampaign` or `cancelCampaign`, blocks campaign auto-completion, and is not counted in the campaign settlement rows or the invoice's released count (`isPayoutReleased`, `src/features/payouts/transfer-state.ts`). It keeps its `stripeTransferId`, so the sweep and reconcile skip it and never create a second transfer. Paying the creator again is a manual step outside the app.
- The self-billed invoice calls keep their own `payoutId`-derived keys with a step suffix (see [`./self-billed-invoices.md`](./self-billed-invoices.md)), reused on every retry. Issuance holds a claim on the payout, so of two overlapping releases only one issues and the other reports `already_released` (see [Idempotency design](./self-billed-invoices.md#idempotency-design)).
- A Transfer created outside the app (by hand in the Stripe dashboard, e.g. to fund a payout from a different currency balance) is not linked automatically: the `transfer.*` webhook only matches on `metadata.payout_id`. An admin links it from the payout detail page (Transfer card, shown while the payout has no transfer), or a developer runs `pnpm script:link-transfer <payoutId> <transferId> [--nl-vat] [--draft] [--dry-run]`. Both go through `linkPayoutTransfer` (`src/features/payouts/link-transfer.ts`): it refuses a payout that already has a transfer, a transfer linked to another payout or tagged with another `payout_id`, a transfer to another connected account and a reversed transfer. Then it claims the payout: it records the transfer and the creator-side landed amount only while the payout has no transfer, and undoes the write when another payout holds the same transfer, so two links at once never both stick. The Transfer already exists on Stripe, so the database claim is the lock here, not the Stripe call. After the claim it tags the Transfer with `payout_id` on Stripe (a failed tag undoes the claim) and issues the self-billed invoice. The caller reconciles the campaign. A failed issuance keeps the link and marks the payout retryable. `--draft` and `--dry-run` are script-only.
- `readCreatorSettlement` is the one place that inspects Stripe's post-conversion shape (expanded `destination_payment` + connected-account `BalanceTransaction`). Keeping that knowledge isolated there means a future locked-rate strategy slots in without touching the rest of the release flow.

## FX display estimates

The admin UI shows an estimated creator-currency payout using ECB mid-market rates from frankfurter.app, cached in the `FxRate` collection and lazily refreshed once per day on first access (`src/lib/fx.ts`, `convertCents`). This is display-only and never touches a money path - actual amounts always come back from Stripe. `convertCents` returns `null` on failure and the UI must hide the estimate rather than show a misleading value.

The admin home balance chart uses the same estimate. It shows one row per held currency (`src/features/payouts/settlement-currency.ts`). Ready payouts in an unheld currency fold into the row of the currency they settle in (EUR) at the estimated value, with a muted note that lists the original amounts. When the estimate fails, those payouts stay out of the row amounts and the note says they could not be estimated (`buildBalanceRows` in `src/features/payouts/balance-segments.ts`).

## Payout mode

`Creator.payoutMode` defaults to `"manual"`: releasable via admin action (per-payout, per-invoice, bulk) but never auto-released even once both gates pass. `"auto"` mode goes through the same `releasePayout`, but is driven by `reconcileCampaign` instead of an admin click.

Payout status (`released` / `pending` / `awaiting_payment`) is derived at render time from `stripeTransferId` and invoice-paid state - it is never stored as its own field.

## Webhooks

Two endpoints (platform account, Connect), each independently signature-verified. A verified event with no registered handler is acknowledged `200`, not rejected: once the signature checks out the event is authenticated, so a `400` buys no security, and Stripe retries any non-2xx delivery for ~3 days - rejecting unhandled-but-verified types would just pile up failed deliveries for nothing. Non-2xx is reserved for cases where a retry could actually succeed (bad/missing signature, missing webhook secret, a throwing handler). The same holds for a signed body that is not a usable event (not an object, or a `type` that is not a string): it gets `200` with a warning and no handler runs. A handler counts only when the route's own handler map holds the type, so a built-in name such as `__proto__` or `constructor` is an unhandled type. On the Connect endpoint, Stripe's `parseEventNotification` rejects a body that is not an object, so that body still gets `400`.

`invoice.sent` syncs the invoice, then emails the brand's extra recipients (see Extra invoice recipients).

`invoice.deleted` on a campaign-linked draft removes the local `Invoice` row; the next draft save recreates it through the ensure-draft-invoice routine. `invoice.updated` on a draft only refreshes the mirror fields - the campaign stays the single writer of its own draft, so the next save overwrites whatever changed in the Stripe dashboard.

- `charge.refunded`, `credit_note.created` and `credit_note.voided` store the refunded and credited totals on the paid `Invoice` (`amountRefunded`, `amountCredited`, in cents). Stripe keeps such an invoice `paid`, so the totals are the only signal.
- `transfer.reversed` stores `Payout.transferAmountReversed` and `transferReversedAt`. The payout keeps its `stripeTransferId`.
- Each handler re-reads Stripe and writes absolute values, so redelivery and out-of-order delivery converge, and it notifies admins (with the campaign link) only when a stored amount rises.

Endpoint setup, the subscribed event check, and the Connect v2-vs-v1 rationale live in [`./stripe-connect.md`](./stripe-connect.md).

## Money reconciliation

`pnpm script:reconcile-money [--campaign <id>] [--json]` compares each campaign with Stripe: brand invoice status and amounts, refunds, credit notes, creator transfers (found by `metadata.payout_id` and `campaign_id`), transfer reversals and self-billed invoices. It is read only. It never writes to MongoDB or Stripe. It exits 1 when any mismatch exists, 2 when it refuses to run.

Run it by hand, never on a schedule. Run it after a billing fix, before a release that touches billing, and when a Stripe dashboard action may have bypassed the app. Mismatches are reported, never repaired. Fix each one by hand.

- It compares the totals the app stores with Stripe's. `refund_unrecorded` fires when the sum of `amount_refunded` over the invoice's charges differs from `Invoice.amountRefunded`. `credit_note_unrecorded` fires when the sum of issued credit notes differs from `Invoice.amountCredited`. `transfer_reversed` fires when the transfer's `amount_reversed` differs from `Payout.transferAmountReversed`. A missing stored amount counts as 0. Each mismatch is one line per invoice or transfer, not per refund.
- A live key (`sk_live_`, `rk_live_`) needs `--confirm-live`. Pass it only with explicit operator approval.
- Code: `src/features/money-reconciler/`. `readStripeState` reads Stripe. `compareCampaign` is pure. The contract test `tests/contract/reconciler.contract.test.ts` checks both against the sandbox.

## Idempotency keys on Stripe writes

Every Stripe write carries an idempotency key built with `stripeIdempotencyKey`, so a retry after a lost response replays the first result instead of running the write again. The `stripe-write-needs-idempotency-key` lint rule enforces it. A write may go without a key only when a key would make a retry wrong, and then its `biome-ignore lint/plugin/stripe-write-needs-idempotency-key:` comment says why it is safe and names `#1065`; `lint/rules.test.ts` fails on a bare or reasonless one. The exceptions (`#1065`):

- The keyless draft `invoices.create` and `invoiceItems.create`: a replayed key would hand back a draft deleted since (see [`./campaigns.md`](./campaigns.md)).
- The draft sync's `invoiceItems.create`, `invoiceItems.update` and `invoices.update`: the update calls set absolute values. The create is not idempotent: it runs only after a fresh read found no item on the draft, and two syncs of one draft never overlap, because a save holds `Campaign.invoiceWriteStartedAt`, activation holds `activationStartedAt` and refuses saves, and void-revert syncs only a campaign with no live invoice, so it creates a draft instead. A key would refuse a later save with another amount.
- `customers.update` (brand billing details, the creator's buyer email) and both `transfers.update` metadata tags: each sets absolute values.
- `taxIds.create`: a save first lists the customer's tax ids and creates only a missing one, and the catch treats Stripe's duplicate refusal as done.
- `v2.core.accountLinks.create`: see [`./stripe-connect.md`](./stripe-connect.md#creator-onboarding-flow).

`finalizeAndSendStripeInvoice` and `voidStripeInvoice` require a key. A brand's Stripe customer is created before its organization, so it is keyed on the resolved slug and a short hash of the details sent to Stripe: `brand-<slug>-customer-<12 hex of the SHA-256 of the create parameters>` (`#1065`, decided 2026-12-17). A retry with the same details (an owner email that already had an account, fixed on the next try) replays the same customer. A retry, or a brand deleted and created again, with changed details within 24 hours gets a new key and a new customer, so Stripe never refuses it; the first customer stays unused in Stripe.

## Policy decisions

### Replacement invoice

An early release can leave an active campaign with no live bill: the brand invoice is later voided or marked uncollectible in Stripe, but the transfer already left, so the campaign can neither return to draft nor be cancelled. An admin then issues a replacement brand invoice from the next-action card ("Issue replacement invoice", `adminIssueReplacementInvoiceAction`, `issueReplacementInvoice` in `src/features/campaigns/replacement-invoice.ts`).

- Allowed only when the campaign is `active` and not archived, at least one payout has a transfer id, and the latest invoice is `void` or `uncollectible`. The latest invoice is re-read from Stripe first, so a stale `uncollectible` row that was since paid is refused. Any draft, open or paid invoice refuses it, because a second invoice would bill the brand twice. The pure gate is `canIssueReplacementInvoice` in `replacement-gate.ts`.
- The invoice is built like activation's: the campaign's current total, brand VAT treatment (NL VAT rate, or the reverse charge footer plus the EU VAT ID check from `#588`), reference and payment terms, via `buildStripeInvoiceSpec`. It is then finalized and sent, and a new `Invoice` row is created. The old row stays as history. Payouts and deliverables are not touched.
- Idempotency: every Stripe call is keyed `campaign-<campaignId>-replacement-<voidedInvoiceId>` plus `-create`, `-item`, `-due-date`, `-finalize` and `-send`. Unlike draft creation (see the Draft invoice section), this create is keyed on purpose: it is the only create that finalizes in the same request, so a retry after a partial failure must reuse the same Stripe invoice and item. The due date counts from the draft's `created` time, not from now, so a retry sends the same due date under the same `-due-date` key. The key follows the voided invoice, so a later void of the replacement gets a fresh key. Stripe replays a key for 24 hours only.
- `reconcileCampaign` runs afterwards, so the paid replacement completes the campaign through the normal path.
- Creator payouts are never reversed or clawed back (see the refunds decision below).

Dated domain decisions that govern invoicing, FX, refunds, and VAT handling:

- **2026-04-20 — No FX rate lock; shared currency movement:** Campaigns are priced in the brand's currency and converted only at payment and transfer time, so both Eggflame and creators carry FX movement. Eggflame absorbs Stripe's platform-side conversion fees.
- **2026-05-28 — Three-tier B2B brand VAT:** Eggflame bills B2B only: Dutch brands pay 21% NL VAT, non-Dutch EU brands receive 0% reverse charge (`BTW verlegd`), and non-EU brands receive no tax.
- **2026-09-15 — Early payout release ("Release anyway"):** Admins can release a single payout before the brand invoice is paid, behind a confirmation warning that funds come from the pooled Stripe balance.
- **2026-09-17 — Ex-VAT internal pricing and platform fee:** Campaign pricing and platform fee percentages are computed on ex-VAT line items before brand VAT is added (`2026-11-05`). Creator VAT is never billed to the brand (`2026-12-02`, `#557`).
- **2026-12-02 — Draft brand invoices keep `auto_advance` off:** Draft invoices keep `auto_advance` off on create and every sync so Stripe never finalizes a draft before activation (`#561`).
- **2026-12-03 — EU brand VAT ID required:** Non-Dutch EU brands must provide a valid EU VAT ID before invoicing so reverse-charge invoices are valid (`#588`).
- **2026-12-03 — Card-paid overflow and quarterly VAT fronting:** When Dutch creator VAT pushes campaign payouts above a card-paid brand invoice, the overflow transfers from the general platform Stripe balance (`#560`). Eggflame fronts creator VAT until quarterly VAT recovery.
- **2026-12-03 — Dutch VAT billed and settled in EUR only:** Dutch brands are billed in EUR (not USD or GBP), and Dutch VAT-registered creators settle in EUR, so foreign-currency invoices do not carry Dutch VAT or a separate EUR VAT line.
- **2026-12-03 — Refunds absorbed by Eggflame:** Brand refunds are exceptional and never clawed back from creators. Released creator payouts stay final and any refund comes out of Eggflame's margin, with no self-billed credit-note clawback flow.
- **2026-12-03 — Refund and credit block on unreleased payouts (`#569`):** A refunded or credited brand invoice blocks release of the campaign's unreleased payouts until an admin reviews the campaign. Released payouts stay final. A fully reversed transfer no longer counts as released and is never re-sent automatically.
- **2026-12-03 — Replacement invoice after early release and void:** If a payout was released early ("Release anyway") and the open brand invoice is later voided or marked uncollectible, admins can issue a replacement brand invoice on that active campaign rather than reversing the transfer (`#589`).
- **2026-12-16 — Extra invoice recipients (`#1127`):** Eggflame emails each sent invoice to the extra addresses a brand chooses, once per invoice and address. Stripe cannot add recipients to its own email.

## Related docs

- [`./campaigns.md`](./campaigns.md) - status lifecycle, activation
- [`./self-billed-invoices.md`](./self-billed-invoices.md) - creator-side proof of expense issued per released payout
- [`./stripe-connect.md`](./stripe-connect.md) - Connect onboarding, webhook endpoint configuration
