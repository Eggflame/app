# Billing Overview

The billing system has two independent halves that share no entities and no money:

- **[Invoices](./invoices.md)** — how the brand pays Eggflame. A thin mapping to Stripe Invoices on the platform account.
- **[Payouts](./payouts.md)** — how Eggflame pays the creator. A thin mapping to Stripe Transfers, plus the creator-side proof-of-expense ([self-billed invoices](./self-billed-invoices.md)) issued on the creator's connected account.

They are linked by `campaignId` (and only `campaignId`). A campaign produces one brand-side `Invoice` and N creator-side `Payout` rows (one per creator-linked line item). The brand paying its invoice does not automatically transfer money to creators: release is gated on **two independent conditions** — the admin has approved the creator's [deliverable](./deliverables.md) (delivery sign-off) **and** the brand invoice is paid. The two can land in either order; the idempotent `reconcileCampaign` coordinator releases each ready auto-mode payout and rolls the campaign up to `completed` once both hold ([see payout release](./payouts.md#payout-release)).

## End-to-end flow

```mermaid
sequenceDiagram
    actor Admin
    actor Brand
    actor Creator
    participant App as Eggflame
    participant Stripe

    Admin->>App: Create campaign + line items (one Deliverable each)
    Admin->>App: Activate campaign
    alt Brand autoFinalizeInvoices = true
        App->>Stripe: Create + finalize + send Invoice (campaign currency)
    else Brand autoFinalizeInvoices = false
        App->>Stripe: Create draft Invoice (campaign currency)
    end
    App->>App: Store Invoice + pending Payout records in DB

    note over Admin,Stripe: Gate 1 (sign-off) and Gate 2 (payment) — either order

    Admin->>App: Approve deliverable(s) — delivery sign-off
    Brand->>Stripe: Pay via hosted invoice page
    Stripe->>App: Webhook: invoice.paid

    note over App: reconcileCampaign (runs on approval AND invoice.paid)<br/>releases ready payouts once both gates pass

    alt Creator payoutMode = auto
        App->>Stripe: Verify creator account status
        App->>Stripe: Create Transfer to creator Connect account
        App->>App: Update Payout with stripeTransferId
        App->>Stripe: Issue self-billed invoice on connected account
    else Creator payoutMode = manual
        Admin->>App: Release payout(s) manually
        App->>Stripe: Create Transfer to creator Connect account
        App->>App: Update Payout with stripeTransferId
        App->>Stripe: Issue self-billed invoice on connected account
    end

    App->>App: Auto-complete campaign once all deliverables approved + paid
    App->>Creator: Email: payout released (amount + campaign)
```

> The creator does not log in to view earnings — there is no creator portal. Notification is email-only.

## Where to read next

| If you care about… | Read |
|---|---|
| Delivery sign-off, the approval gate, auto-completion | [`deliverables.md`](./deliverables.md) |
| What the brand sees, currency locking, Stripe invoice fields | [`invoices.md`](./invoices.md) |
| Releasing money to creators, FX, platform fee, auto vs manual | [`payouts.md`](./payouts.md) |
| The creator-side invoice issued per released payout | [`self-billed-invoices.md`](./self-billed-invoices.md) |
| How campaigns transition and trigger invoicing | [`campaigns.md`](./campaigns.md) |
| Stripe Connect onboarding for creators | [`admin-management.md`](./admin-management.md) |
