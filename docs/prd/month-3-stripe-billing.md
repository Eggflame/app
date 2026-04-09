# PRD: Month 3 — Stripe Brand Billing

> **Implementation notes (April 2026):**
>
> - Invoice auto-generation implemented via `maybeCreateCampaignInvoice()` in `features/invoices/campaign-invoice.ts` — validates 4 preconditions (budget > 0, creator assigned, brand has stripeCustomerId, creator has stripeAccountId)
> - No Stripe webhooks yet — invoice status fetched live from Stripe API when pages load
> - Invoices are always in EUR
> - `autoFinalize` option controls whether invoice is sent immediately or kept as Stripe draft
> - Admin invoice management (edit line items, void, resend) not yet implemented — only creation
> - Moneybird integration is out of scope for this app (separate system)
> - Finance section split into top-level `/admin/invoices` and `/admin/payouts` (not nested under `/admin/finance/`)

## Problem Statement

Eggflame's founder currently invoices brands manually (via Stripe) for campaign work. There is no automated way to generate invoices from campaign data, track payment status, or link brand payments to creator payouts. Brands have no self-service visibility into their invoices. The founder cannot see Eggflame's margin per campaign at a glance.

## Solution

Integrate automated Stripe Invoicing for brand billing, link payments to creator payouts for margin tracking, and add invoice visibility to the brand and admin portals:

1. **Automatic invoice generation** from campaign data — single line item with campaign name and total budget
2. **Full invoice management** for admins — generate, edit line items, void, resend, mark as paid manually
3. **Stripe webhook handling** for invoice payment status synchronization
4. **Brand portal invoice view** — list of invoices with status, amounts, and links to Stripe hosted payment pages
5. **Payout-invoice linking** — connect creator payouts to campaign invoices
6. **Margin tracking** — admin can see brand payment vs creator payout per campaign (Eggflame keeps the difference)

Note: Moneybird integration (creating invoices in Moneybird, adding payments) is handled by a separate Cloud Function outside this application. The Stripe webhooks in this app focus on syncing data for the platform.

## User Stories

1. As an admin, I want an invoice to be automatically generated when I create a campaign, so that I can bill the brand without manual work
2. As an admin, I want the invoice to be pre-filled with the campaign name and budget as a single line item, so that I don't have to enter billing details manually
3. As an admin, I want to edit invoice line items before sending, so that I can customize the invoice if needed
4. As an admin, I want to void or cancel an invoice from the admin panel, so that I can handle billing changes
5. As an admin, I want to resend an invoice to a brand, so that I can follow up on unpaid invoices
6. As an admin, I want to manually mark an invoice as paid (for out-of-band payments), so that I can reconcile edge cases
7. As an admin, I want to see all invoices in a table under Finance, so that I have a global view of billing
8. As an admin, I want to see invoice status within each campaign's detail page, so that I can manage billing in campaign context
9. As an admin, I want to see the margin per campaign (brand payment minus creator payouts), so that I can track Eggflame's revenue
10. As an admin, I want payouts linked to the campaign's invoice, so that I can see the full financial picture (brand paid X, creators received Y, margin Z)
11. As an admin, I want to see when a brand has paid their invoice (via webhook status update), so that I know when to release creator payouts
12. As a brand, I want to see a list of my invoices with amount, date, and status (open/paid), so that I can track my payments
13. As a brand, I want a link to the Stripe hosted invoice page for each invoice, so that I can pay directly
14. As a brand, I want my campaign to show payment status, so that I know if my invoice has been settled
15. As a developer, I want invoice payment webhooks handled reliably (idempotent, signature-verified), so that payment status stays in sync

## Implementation Decisions

### Campaign → Invoice Flow

1. Admin creates a campaign (with brand, budget, period, brief)
2. System automatically generates a Stripe Invoice for the brand's organization
3. Invoice has a single line item: campaign name + total budget amount
4. Admin can edit line items, add items, or modify before the invoice is finalized
5. Invoice is sent to brand via Stripe's hosted invoice email
6. Brand pays via Stripe's hosted invoice page
7. Stripe webhook notifies the platform when the invoice is paid
8. Admin can then release creator payouts (built in Month 2)

### Campaign Status

- Status enum stays as `Draft`, `Active`, `Completed` (no change from Month 1)
- Invoice/payment state is tracked separately on the invoice record, not on the campaign status
- The admin uses invoice payment status as a signal to activate the campaign and release payouts, but this is a manual decision

### Invoice Model

- One invoice per campaign (1:1 mapping)
- Store Stripe Invoice ID, status, amount, line items reference, brand organization reference, campaign reference
- Stripe is the source of truth for invoice data; local records store references and synced status

### Admin Invoice Management

- **Generate**: Auto-generated on campaign creation
- **Edit**: Modify line items before sending (via Stripe API)
- **Void/Cancel**: Cancel an unpaid invoice
- **Resend**: Re-send the invoice email to the brand
- **Mark as Paid**: Manually mark an invoice as paid for out-of-band payments
- **View**: Invoice table in Finance section + inline in campaign detail page

### Financial Tracking

- **Payout-Invoice linking**: Each payout record references the campaign and its associated invoice
- **Margin calculation**: Per campaign — invoice amount (what brand paid) minus sum of payouts (what creators received) = Eggflame margin
- **Admin Finance view**: Shows campaigns with invoice amount, total payouts, and margin

### Webhook Events (Invoice)

- `invoice.created`, `invoice.finalized`, `invoice.paid`, `invoice.voided`, `invoice.marked_uncollectible`
- Handled at existing `/api/webhooks/stripe` Hono endpoint (extend Month 2 webhook handler)

### Brand Portal Updates

- Add "Invoices" to brand sidebar navigation (or show under existing campaign view)
- Invoice list: date, amount, status (Open/Paid/Void), link to Stripe hosted page
- Campaign detail shows payment status badge

### Emails

- Stripe handles all invoice-related emails (invoice created, payment reminders, payment confirmation)
- No custom Eggflame emails needed for Month 3

## Testing Decisions

### Modules to test:

1. **Invoice generation flow**: Admin creates campaign → verify invoice appears in admin panel with correct amount and status → verify invoice appears in brand portal
2. **Brand portal invoices**: Brand login → invoice list with correct status → Stripe payment link present
3. **Admin invoice management**: Generate, edit line items, void, resend, mark as paid → verify status changes reflect correctly in both admin and brand views

Note: Stripe webhook events in test mode may require Stripe CLI or mock webhook delivery.

## Out of Scope

- Moneybird integration (handled by separate Cloud Function)
- Automated payout release on invoice payment (admin manually decides when to release payouts)
- Recurring/subscription billing
- Multiple invoices per campaign
- Credit notes or refunds
- Tax calculation (handled by Stripe if configured)
- Custom invoice email templates (Stripe's default emails are used)
- Financial reporting or export beyond the admin Finance view

## Further Notes

- This month marks the point where real money flows through the platform. The flow is: Brand pays invoice → Admin verifies → Admin releases payout to creator. All three steps are manual admin actions.
- The margin tracking is a simple calculation (invoice amount - total payouts) displayed in the admin view. No separate margin model is needed — it's a computed value.
- Consider adding a visual indicator on the campaign detail page when the invoice is paid but payouts haven't been released yet — this is the admin's action prompt.
- The separate Moneybird Cloud Function will consume Stripe webhook events independently. Ensure the webhook endpoint in this app doesn't interfere with other webhook consumers (Stripe supports multiple webhook endpoints).
