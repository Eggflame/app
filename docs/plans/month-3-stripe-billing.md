# Plan: Month 3 — Stripe Brand Billing

> Source PRD: `docs/prd/month-3-stripe-billing.md`

## Architectural decisions

Durable decisions that apply across all phases:

- **Invoice model**: One invoice per campaign (1:1 mapping). Store Stripe Invoice ID, status, amount, line items reference, brand org reference, campaign reference.
- **Source of truth**: Stripe for all invoice data. Local records store references and synced status only.
- **Invoice generation**: Auto-generated on campaign creation with campaign name + budget as single line item. Admin can edit before sending.
- **Campaign status**: Unchanged — Draft/Active/Completed. Invoice/payment state tracked separately on the invoice record.
- **Webhook events**: `invoice.created`, `invoice.finalized`, `invoice.paid`, `invoice.voided`, `invoice.marked_uncollectible` — extend existing `/api/webhooks/stripe` handler
- **Margin calculation**: Computed value (invoice amount - sum of payouts) — no separate margin model
- **Moneybird**: Handled by separate Cloud Function outside this app
- **Emails**: Stripe handles all invoice-related emails (no custom Eggflame emails for Month 3)
- **Money flow**: Brand pays invoice → Admin verifies → Admin releases payout to creator. All manual.

---

## Phase 1: Invoice Model & Auto-Generation

**User stories**: US 1, 2, 15

### What to build

When an admin creates a campaign with a budget and brand, the system automatically generates a Stripe Invoice for the brand's organization. The invoice has a single line item with the campaign name and total budget amount. Webhook handling is extended to sync invoice status. The invoice model stores Stripe references and synced status in the local database.

### Acceptance criteria

- [ ] Invoice model defined in Prisma (Stripe Invoice ID, status, amount, brand org ref, campaign ref)
- [ ] Creating a campaign with a budget and brand auto-generates a Stripe Invoice
- [ ] Invoice has a single line item: campaign name + budget amount
- [ ] Stripe webhook handler processes invoice events (created, finalized, paid, voided, marked_uncollectible)
- [ ] Invoice status syncs correctly from Stripe webhooks
- [ ] Campaign creation still succeeds even if invoice generation fails (with admin notification)

---

## Phase 2: Admin Invoice Management

**User stories**: US 3, 4, 5, 6, 7, 8

### What to build

Full admin invoice management. Admin can edit invoice line items before sending (via Stripe API), void/cancel unpaid invoices, resend invoice emails to brands, and manually mark an invoice as paid for out-of-band payments. An invoice table in the Finance section provides a global view. Campaign detail pages show inline invoice status.

### Acceptance criteria

- [ ] Admin can edit invoice line items before the invoice is finalized
- [ ] Admin can void/cancel an unpaid invoice
- [ ] Admin can resend an invoice email to the brand
- [ ] Admin can manually mark an invoice as paid
- [ ] Finance section has an invoice table showing all invoices with filtering
- [ ] Campaign detail page shows invoice status inline
- [ ] All admin actions correctly update both Stripe and local records

---

## Phase 3: Brand Portal Invoices

**User stories**: US 12, 13, 14

### What to build

Add invoice visibility to the brand portal. Brands see a list of their invoices with amount, date, and status (Open/Paid/Void). Each invoice has a link to the Stripe hosted payment page. Campaign views show a payment status badge.

### Acceptance criteria

- [ ] Brand portal shows invoice list with amount, date, and status
- [ ] Each invoice has a clickable link to Stripe's hosted payment page
- [ ] Campaign detail view in brand portal shows payment status badge
- [ ] Invoices navigation added to brand sidebar (or visible under existing campaign view)

---

## Phase 4: Margin Tracking & Payout Linking

**User stories**: US 9, 10, 11

### What to build

Link creator payouts to campaign invoices for financial tracking. Admin can see the full financial picture per campaign: what the brand paid (invoice amount), what creators received (sum of payouts), and Eggflame's margin (the difference). The Finance view shows campaigns with invoice amount, total payouts, and margin. A visual indicator on campaign detail pages shows when an invoice is paid but payouts haven't been released.

### Acceptance criteria

- [ ] Payout records reference the campaign's associated invoice
- [ ] Admin Finance view shows per-campaign: invoice amount, total payouts, margin
- [ ] Margin is calculated as invoice amount minus sum of payouts
- [ ] Campaign detail page shows visual indicator when invoice is paid but payouts are unreleased
- [ ] Admin can see when a brand has paid their invoice as a signal to release payouts
