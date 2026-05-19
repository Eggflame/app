# 06 — Invoices

## Goal

Verify the brand-side billing path end-to-end: invoice list, manual invoice creation, finalize a draft invoice in Stripe, pay it with a test card, and confirm the `invoice.paid` webhook updates the local `Invoice` record.

## Preconditions

- 05-campaigns-lifecycle passed.
- `Spring Launch` is **completed** and has an associated Stripe **draft** invoice for €2,645.00.
- Stripe CLI forwarder running (`stripe listen --forward-to localhost:3000/api/stripe/webhook`).
- Stripe test dashboard open at https://dashboard.stripe.com/test/invoices.

---

## A. Invoice list page

1. **Do:** Navigate to `/admin/invoices`.
   **Expect:** Heading "Invoices" with description "Manage invoices sent to brands and payouts to creators." A data table below. The table includes at least the invoice auto-created for `Spring Launch` and the one for the cancelled campaign from 05.
2. **Expect (columns):** Brand, Campaign, Amount, Status (denormalized `stripeInvoiceStatus` — should read **draft** for both), Created date. A "Create Invoice" button at the top-right of the toolbar.
3. **Do:** Click the `Spring Launch` row.
   **Expect:** Lands on `/admin/invoices/<id>`. Detail page shows the invoice's brand, campaign, amount, status, and a "View on Stripe" link (only after finalization — for a draft, the link may be hidden or labeled differently). Per-payout release buttons appear in a section below.

---

## B. Finalize the draft invoice in Stripe

The Eggflame admin UI does **not** include a finalize button (auto-finalize is a brand-level toggle covered in 02-brands section F). To finalize a one-off draft, go to Stripe.

1. **Do (Window B):** Open the matching invoice in https://dashboard.stripe.com/test/invoices (filter by metadata: `eggflame_campaign_id = <spring-launch-id>`).
2. **Do:** Click **Finalize invoice**. Then **Send invoice** (Stripe emails the brand owner, though in test mode no email actually leaves).
   **Expect (Eggflame):** Within ~10 seconds, refresh the local invoice list. The invoice status flips to **open** (Stripe's terminology). A `hosted_invoice_url` is now available.

---

## C. Pay the invoice with a test card

1. **Do (Window B):** Open the invoice in Stripe. Click **Pay invoice** (or copy the hosted invoice URL and open it in an incognito tab).
2. **Do:** On the hosted invoice page, click **Pay**. Use Stripe's test card `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP. Submit.
   **Expect:** Stripe confirms payment. The hosted page shows "Paid".
3. **Expect (Stripe CLI terminal):** An `invoice.paid` event is delivered to `localhost:3000/api/stripe/webhook` and returns 2xx. (If it returns 4xx, check `STRIPE_PLATFORM_WEBHOOK_SECRET` matches the CLI's signing secret.)
4. **Expect (Eggflame UI, within ~10s):** On the invoice detail page, status flips to **paid**, paid date is populated.
5. **Expect (Eggflame):** On the campaign detail page (`/admin/campaigns/<spring-launch-id>` → Payouts tab), both payout rows flip from `awaiting_payment` to `pending` — they are now ready for release in [07-payouts.md](./07-payouts.md).

---

## D. Brand currency lock kicks in

This proves the lock behaviour referenced in 02-brands section E.

1. **Do:** Navigate to the brand detail page → Billing tab.
   **Expect:** The Currency field is now **disabled** with a "Locked by the first finalized invoice." hint. Attempting to save a different currency via API would also be rejected server-side.
2. **Do:** Other Billing fields (address, tax ID, payment terms) remain editable.

---

## E. Manual invoice creation (one-off, against an existing campaign)

There's no campaign-less invoice path today, but the UI allows creating an extra invoice tied to an existing campaign for ad-hoc charges.

1. **Do:** `/admin/invoices` → click **Create Invoice**.
   **Expect:** A Dialog (NOT a sheet) opens with a form: Campaign (select), Amount (money input — currency matches the selected campaign), Description (optional), Due date (optional, defaults to 30 days).
2. **Do:** Select `Spring Launch`. Amount `50.00`. Description `Extra deliverable charge`. Leave due date blank.
3. **Do:** Click **Create & Send Invoice**.
   **Expect:** Spinner, toast "Invoice created and sent to brand", dialog closes, redirected to `/admin/invoices`. A new row appears with status **open** (Stripe finalizes ad-hoc invoices immediately).
4. **Expect (Stripe):** New invoice in the Stripe dashboard for €50.00, status `open`.

---

## F. Webhook resilience — replay an event

1. **Do (Stripe CLI):** From the CLI terminal, copy a recent `invoice.paid` event id and replay it: `stripe events resend <evt_id>`.
   **Expect:** Endpoint returns 2xx. The Eggflame DB is idempotent — payout rows don't get re-released, invoice fields don't get double-updated. No errors in the `pnpm dev` log.

---

## Failure modes

### F1. Invalid signature

1. **Do (terminal):** Stop the Stripe CLI forwarder. Manually `curl -X POST localhost:3000/api/stripe/webhook -d '{}'` with no signature header.
   **Expect:** HTTP 400. The endpoint rejects unsigned requests.
2. **Do:** Restart the forwarder before continuing.

### F2. Unknown event type

1. The platform endpoint allowlist is `invoice.*`, `transfer.*`, `charge.*`, `payment_intent.*`. Any other event (e.g. `customer.updated`) is rejected with HTTP 400. The CLI shows this in its delivery log when it forwards an out-of-allowlist event.

### F3. Manual invoice with amount 0

1. **Do:** In the Create Invoice dialog, set Amount to `0` and submit.
   **Expect:** Validation error (minimum 1).

### F4. Manual invoice without a campaign

1. **Do:** Submit without selecting a campaign.
   **Expect:** Field error "Campaign is required".

### F5. Pay an unfinalized (draft) invoice

1. **Do:** The Stripe hosted invoice URL doesn't exist for draft invoices. You can't pay a draft. There's nothing to test in the UI — Stripe blocks it.

---

## Cleanup

- Leave the paid invoice for `Spring Launch` in place — [07-payouts.md](./07-payouts.md) uses its `paid` state to release payouts.
- The ad-hoc `€50.00` invoice can be voided in Stripe (Window B → invoice → ⋯ → Void) or left as-is.

## Notes

- **Auto-finalize** is a brand-level setting. If you flip it ON in 02-brands section F before activating a campaign in 05, the invoice arrives `open` instead of `draft`, skipping section B here. Keep it OFF for the linear walkthrough.
- The Eggflame UI deliberately does not include a "finalize" button — all finalization happens in Stripe so the platform team has a chance to QA each invoice in the dashboard before sending.
- The `invoice.paid` webhook also triggers `releaseAutoPayoutsForCampaign` for any creators in `payoutMode: "auto"`. We test this explicitly in [07-payouts.md](./07-payouts.md) section D.
