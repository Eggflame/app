# 07 — Payouts

## Goal

Verify the creator-side disbursement path: payout list/table, per-payout release, FX quote behaviour, self-billed invoice issuance, retry-failed-issuance, and the auto-release path triggered by `invoice.paid` for creators in `payoutMode: "auto"`.

## Preconditions

- 06-invoices passed.
- `Spring Launch` is **completed** and its brand invoice is **paid**.
- Two `Payout` rows for that campaign exist in **pending** status (invoice paid, no transfer yet).
- The line-item creator is Stripe-verified.
- Stripe CLI forwarder running.
- Stripe test dashboard open at https://dashboard.stripe.com/test/connect/transfers.

---

## A. Payouts list page

1. **Do:** Navigate to `/admin/payouts`.
   **Expect:** A data table with one row per `Payout` (read directly from the `Payout` table, not grouped per invoice). Both `Spring Launch` payouts visible as two separate rows.
2. **Expect (columns):** Brand, Creator, Campaign, **Amount** (what the brand paid for this payout = line-item + proportional platform-fee share), **Platform fee** (this payout's share, distributed proportionally from `Campaign.platformFeeAmount` via `distributePlatformFeeAcrossPayouts`), **Creator amount** (Amount minus Platform fee — what the creator actually receives), Invoice status, Payout status, Released at, Actions.
3. **Expect (Actions column):** A per-row `Release` button. It uses `releasablePayoutGate`: enabled when invoice is paid + campaign is completed + payout not yet transferred + amount > 0; otherwise rendered disabled with a tooltip carrying the gate's `reason` (e.g. "Invoice must be paid first"). Released payouts show no button.
4. **Do:** Click a payout row.
   **Expect:** Navigates to `/admin/campaigns/<id>?tab=payouts#payout-<payoutId>`. The Payouts card scrolls the targeted row into view and pulses a primary ring briefly. (Until #119 ships, the admin still has to click the Payouts tab once before the row is visible — the anchor scroll runs on tab-content mount.)
5. *Bulk selection (checkboxes + bottom action bar) is out of this slice; see #4b.*

---

## B. Release a single payout (manual mode)

Creators have `payoutMode = "manual"` by default. We'll release the two payouts manually.

1. **Do:** Navigate to `/admin/campaigns/<spring-launch-id>` → Payouts tab.
   **Expect:** Two payout rows. Each has a **Release** button (visible because: invoice paid, no transfer, amount > 0).
2. **Do:** Click **Release** on the first row.
   **Expect:** An AlertDialog "Release payout?" with the creator name and amount. Confirm button reads "Release €X,XXX.XX".
3. **Do:** Confirm.
   **Expect:** Spinner, then a green toast "Released €1,500.00 to \<creator\>". The row status flips to **released**, the **Release** button disappears, the transfer amount/date columns populate.
4. **Expect (Window B):** Within ~5 seconds, refresh https://dashboard.stripe.com/test/connect/transfers. A new Transfer (`tr_…`) appears: amount €1,500.00, destination `acct_…` of the creator, currency `eur`, metadata `eggflame_payout_id`.
5. **Expect (Stripe CLI terminal):** A `transfer.created` event fires and the endpoint returns 2xx.
6. **Expect (creator's connected account):** Open https://dashboard.stripe.com/test/connect/accounts → click the creator's account → Invoices. A new self-billed invoice was issued on their account (supplier = creator, customer = Eggflame's legal entity from the Platform row). Status: paid (paid out-of-band, since the Transfer moved the funds). Bracketed line description should start with `[PO-001]` (the campaign reference id).
7. **Expect (Eggflame UI):** Back on the Payouts tab, the row's `selfBillingStatus` column (if shown) reads **issued**.
8. **Expect (creator email):** In the `pnpm dev` terminal, find a logged "Payout released" email to the creator's owner address, mentioning the campaign name and €1,500.00.

---

## C. Release the second payout the same way

Repeat section B for the second line item (`Teaser short`, €800.00). After this both payouts for `Spring Launch` are **released**.

---

## D. Auto-release on `invoice.paid` (auto mode)

We need a fresh campaign whose creator is in auto mode.

### D.1 Set up
1. **Do:** Navigate to the verified creator's detail page → Overview → Channels/Settings section → set **Payout mode** to **Auto**. Save.
2. **Do:** Create a new campaign (any name, e.g. `Auto Test`) with brand from 02, one line item: the same creator, €200.00, platform fee €30.00.
3. **Do:** Activate it ([05-campaigns-lifecycle section A](./05-campaigns-lifecycle.md#a-draft--active-the-happy-path)) and complete it ([section C](./05-campaigns-lifecycle.md#c-active--completed)). The Stripe invoice will be in draft.
4. **Do:** In the Stripe dashboard, finalize and send the new invoice.
5. **Do:** Pay it with `4242 4242 4242 4242`.

### D.2 Verify auto-release
1. **Expect (Stripe CLI):** `invoice.paid` event delivered, returns 2xx.
2. **Expect (within ~10s):** On the new campaign's Payouts tab, the single payout row goes **directly from `awaiting_payment` to `released`** without any admin click. Transfer appears in Stripe.
3. **Expect:** Email logged to the creator for €200.00.

### D.3 The "deferred" edge
If `invoice.paid` arrives before the campaign is `completed`, the auto-release is **deferred** (logged, not errored). The re-sweep on `adminTransitionCampaignStatusAction("completed")` releases it later.

1. **Do:** Reproduce: create another campaign, activate it but **don't complete it**, then finalize + pay the invoice in Stripe.
   **Expect:** Within 10s, payout stays in `pending`. Look at the `pnpm dev` log — you should see a "deferred" log line for the auto release attempt.
2. **Do:** Transition the campaign to **completed** in Eggflame.
   **Expect:** Payout flips to `released` immediately (the completion handler re-runs the sweep).
3. **Do (cleanup):** Set the creator back to **Manual** payout mode so later runs don't auto-release unexpectedly.

---

## E. Per-invoice and bulk release

The admin payouts list page exposes shortcut releases.

### E.1 Per-invoice release
1. **Do:** On `/admin/payouts`, find a row whose invoice is paid and payouts are still pending. Click its per-row **Release** button (if present in the current build).
   **Expect:** All pending payouts for that invoice's campaign release in one action via `adminReleasePayoutAction`.

### E.2 Bulk release

1. **Do:** On `/admin/payouts`, tick the checkbox on multiple rows. Note: checkboxes on ineligible rows (already released, invoice unpaid, campaign not completed) are disabled with a tooltip carrying the gate `reason`.
   **Expect:** A bottom action bar appears: "N selected" + a **Release N payouts** button.
2. **Do:** Click the header checkbox.
   **Expect:** Only *eligible* visible rows get selected; ineligible rows stay unticked. Clicking again clears the selection.
3. **Do:** Click **Release N payouts** → confirm the AlertDialog.
   **Expect:** Each selected payout runs through the same `releasePayoutCore` path as the single-row Release. Idempotency keys derive from the payout id, so re-running with overlapping inputs never double-transfers.
4. **Expect (all succeeded):** Green toast `"Released N of N."`. Selection clears. Rows refresh to `released`.
5. **Expect (partial failure):** Warning toast `"Released N of M. K failed."` plus a longer-lived (15s) toast listing each failed row by `<creator>: <reason>`. The reason comes from `releasePayoutCore`'s outcome (`deferred` / `ineligible` / `issuance_failed`) or, for Stripe-side errors, from `describeStripeFailure`.

---

## F. Retry a failed self-billed invoice

This needs a real failure. Easiest way to simulate:

1. **Do:** Temporarily blank the `Platform.legalName` row in Prisma Studio (`pnpm db:studio`) — issuance requires it.
2. **Do:** Trigger a payout release that goes through the Transfer step but fails at self-billed issuance.
   **Expect:** Transfer succeeds (Stripe shows the `tr_…`). The Eggflame UI shows the row as `released` but `selfBillingStatus = failed`. An admin notification appears in the bell icon (top-right of the admin shell).
3. **Do:** Restore `Platform.legalName` in Prisma Studio.
4. **Do:** On the campaign Payouts tab, a **"Retry self-billed invoice"** button appears next to the failed row. Click it.
   **Expect:** Spinner, toast confirming. The status flips to `issued`. The Transfer is NOT re-run (it's already linked).

---

## G. FX quote behaviour

This only meaningfully runs if the creator's currency is not EUR (e.g. USD for a US-based Stripe account).

1. **Do:** Before releasing the next payout, note the estimated payout shown on the campaign line item (e.g. "≈ \$X.XX USD").
2. **Do:** Release the payout. Open the resulting Transfer in Stripe.
   **Expect:** The Transfer is in EUR. Stripe will auto-convert when it lands in the creator's account using the FX quote that was locked at Transfer time. Compare the landed amount with the estimate — they should be within ~2% (FX spread).

---

## Failure modes

### F1. Release blocked by Stripe verification
1. **Do:** Create a campaign with an unverified creator's line item — this is blocked at activation. To test the release-time guard, manually un-verify a creator (e.g. block payouts in their Stripe Connect account) between activation and release.
   **Expect:** Release fails with an error toast naming the Stripe verification issue. No Transfer is created.

### F2. Release blocked by campaign status
1. **Do:** Find an active (not yet completed) campaign with paid invoice + pending payouts. Try **Release** on a per-payout row.
   **Expect:** Server action errors with a message that the campaign must be in `completed` status. (This is the manual path's guard. Auto-mode handles this via the deferred mechanism in D.3.)

### F3. Release blocked when invoice unpaid
1. The **Release** button is only rendered when `invoicePaid && !payout.transfer`. If you somehow trigger the action on an unpaid invoice, it fails server-side.

### F4. Idempotency
1. **Do:** Double-click the Release button quickly.
   **Expect:** Only one Transfer is created (idempotency key `payout-{payoutId}`). No duplicate row in the Stripe transfers list.

### F5. CSV export with no data
1. The CSV export action (`adminExportPayoutsCsvAction`) downloads even when there are zero matching rows. Verify it produces a header-only file rather than erroring. (UI wiring for the export button may be incomplete in the current build — file a bug if missing.)

---

## Cleanup

- All test transfers and self-billed invoices can remain in Stripe test mode.
- Set the creator back to **Manual** payout mode (so a stale auto-mode setting doesn't leak into [08-admins-settings.md](./08-admins-settings.md)).

## Notes

- **EUR is the settlement currency on every Transfer.** Stripe applies FX implicitly on both sides: brand currency → EUR at brand-invoice payment time, EUR → creator currency at deposit time on the connected account. We read the landed amount back from the expanded `destination_payment` after the Transfer settles. There is no rate lock — the creator-currency estimate at quote time is display-only.
- The `releasePayoutCore` function is shared by manual and auto paths. Same gates, same idempotency, same notifications. If you find behavioural divergence between the two, that's a bug.
- The platform fee math is `Math.round(amount × feeRate / 100)`. Rounding accumulates across line items and is reconciled by the realised-margin formula at campaign settlement (PRD #87 user story #22 — not currently exposed in the UI).
