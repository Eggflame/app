# PRD: Month 2 — Stripe Payout Handling & User Portals

> **Implementation notes (April 2026):**
>
> - Payout model uses `platformFeeRate` (fee % snapshot) instead of storing amounts directly — creator amount is computed at release time as `amountPaid - (amountPaid × platformFeeRate / 100)`
> - No webhook endpoint exists yet — invoice/payout status is fetched live from Stripe API via `enrichInvoice()`/`enrichPayout()`
> - Payout is one-per-campaign (unique constraint on `campaignId`), not per-creator-per-campaign
> - Creator portal navigation is simplified: parallel routes at `/dashboard/@creator` with Dashboard and Payouts
> - Brand portal: parallel routes at `/dashboard/@brand` with Dashboard and Invoices
> - Stripe Connect account ID stored as `stripeAccountId` on Organization (auto-created on org creation via `organizationHooks.afterCreateOrganization`)

## Problem Statement

Content creators working with Eggflame need a reliable way to receive payments for completed campaign work. Currently, the founder handles all payments manually — tracking amounts in spreadsheets, making individual bank transfers, and following up on payment status via email. Creators have no visibility into when they'll be paid or whether a payment has been processed.

Additionally, both brands and creators have no self-service portal experience — all information flows through the founder manually.

## Solution

Build Stripe Connect Express integration for creator payouts, an admin payout management system, and minimal self-service portals for both brands and creators:

1. **Stripe Connect Express onboarding** for creators — embedded in the onboarding wizard (non-blocking) with dashboard reminders
2. **Payout management** for admins — per-campaign manual payout release with status tracking
3. **Stripe webhook handling** for payout status synchronization
4. **Creator portal** — minimal dashboard showing assigned campaigns, deliverables (read-only), payout status/history, and Stripe Connect setup
5. **Brand portal** — minimal dashboard showing their campaigns and deliverables (read-only)
6. **Payout notification emails** to creators when payouts are initiated and completed

Note: No actual payouts will be released until Month 3 when brand billing is live. Month 2 builds the infrastructure and creator-facing experience.

## User Stories

1. As a creator, I want to connect my Stripe account during onboarding via Stripe Connect Express, so that I can receive payouts
2. As a creator, I want to skip Stripe Connect setup during onboarding and complete it later, so that I'm not blocked from using the platform
3. As a creator, I want to see a reminder on my dashboard if I haven't completed Stripe Connect setup, so that I know I need to act before payouts can be released
4. As a creator, I want to manage my Stripe Connect account from my settings page, so that I can update my banking details or complete setup at any time
5. As a creator, I want to see a list of my pending, processing, and completed payouts, so that I know when I'm getting paid
6. As a creator, I want to receive an email when a payout is initiated, so that I know money is on the way
7. As a creator, I want to receive an email when a payout is completed, so that I have confirmation of payment
8. As a creator, I want to see my assigned campaigns with their details (brand, dates, budget, brief), so that I have context for my work
9. As a creator, I want to see my deliverables within each campaign (type, deadline, status, instructions), so that I know what's expected
10. As a creator, I want a balanced dashboard showing my tasks, earnings, and campaign context, so that I have a complete picture at a glance
11. As an admin, I want to see a global payouts page under Finance in the sidebar, so that I can manage all payouts across campaigns
12. As an admin, I want to see payout information within each campaign's detail page, so that I can manage payments in campaign context
13. As an admin, I want to trigger a payout to a specific creator for a specific campaign by clicking a "Release payout" button, so that I have full control over when money is sent
14. As an admin, I want to set the payout amount per creator per campaign, so that I can determine compensation
15. As an admin, I want to see payout status (Pending → Processing → Paid) for each payout, so that I can track payment progress
16. As an admin, I want to be notified when a payout fails, so that I can investigate and retry
17. As an admin, I want to retry a failed payout from the admin panel, so that I can resolve payment issues without leaving the app
18. As an admin, I want to see each creator's Stripe Connect account status (not started, pending, verified), so that I know who can receive payouts
19. As a brand, I want to log in and see my campaigns with their details, so that I have visibility into my marketing engagements
20. As a brand, I want to see deliverables within my campaigns with their status, so that I can track progress
21. As a brand, I want a clean, minimal status page experience, so that I'm not overwhelmed with information I don't need
22. As a developer, I want Stripe webhooks handled reliably (idempotent, verified signatures), so that payout status stays in sync

## Implementation Decisions

### Stripe Connect

- **Account type**: Express — Stripe handles onboarding UX and compliance, minimizing implementation complexity
- **Geography**: Global — support creators anywhere Stripe Connect Express is available
- **Onboarding flow**: Embedded as a step in the creator onboarding wizard but non-blocking. If skipped, a persistent prompt appears on the creator's dashboard. Also accessible from Settings at any time.
- **Account status tracking**: Store Stripe Connect account ID and status on the creator's Organization record. Sync status via webhooks.

### Payout Model

- **Granularity**: Per-campaign (not per-deliverable). Admin sets a total payout amount for each creator per campaign.
- **Source of truth**: Stripe. Payout amounts are set in the admin panel and sent to Stripe. Status is synced back via webhooks. The Eggflame database stores Stripe payout IDs and references, not authoritative amounts.
- **Trigger**: Manual. Admin clicks "Release payout" button for each creator-campaign payout. No automatic scheduling.
- **Status flow**: `Pending` → `Processing` → `Paid`. On failure, status becomes a failed state visible to admin with retry capability.
- **Failure handling**: Admin is notified (in-app + email). Admin can retry from the payout management view. No auto-retry.

### Webhook Handling

- **Location**: Hono API route at `/api/webhooks/stripe`
- **Events to handle**: `account.updated` (Connect account status), `payout.paid`, `payout.failed`, `payout.canceled`
- **Requirements**: Signature verification, idempotent processing, structured logging for all webhook events

### Creator Portal

- **Dashboard**: Balanced view showing tasks (upcoming deliverables), earnings (payout summary), and campaign context
- **Campaigns**: Read-only list of assigned campaigns with details (brand, dates, budget, brief)
- **Deliverables**: Read-only list within campaigns showing type, deadline, status, instructions
- **Payouts**: List of payouts with status (Pending/Processing/Paid) and amounts
- **Stripe Connect**: Setup prompt on dashboard if incomplete; full management in Settings
- **Navigation**: Simplified sidebar — Dashboard, My Campaigns, Payouts, Settings

### Brand Portal

- **Dashboard**: Minimal status page — clean and simple
- **Campaigns**: Read-only list of their campaigns with details
- **Deliverables**: Read-only list within campaigns showing status and deadlines
- **Navigation**: Simplified sidebar — Dashboard, My Campaigns, Settings

### Emails (Month 2)

- Payout initiated notification (to creator)
- Payout completed notification (to creator)
- Payout failed notification (to admin)

### Admin Payout Views

- **Global payouts page**: Under Finance in the sidebar. Table of all payouts across campaigns with filtering by status, campaign, creator.
- **Campaign-level payouts**: Within each campaign detail page, a section showing payouts to assigned creators with status and release button.

## Testing Decisions

### Modules to test:

1. **Stripe Connect onboarding flow**: Creator onboarding with Stripe Connect step, skipping and completing later, dashboard reminder visibility
2. **Payout management (admin)**: Creating payouts, setting amounts, releasing payouts, viewing status changes, retrying failed payouts
3. **Creator portal**: Login, dashboard with campaigns/deliverables/payouts, navigation, Stripe Connect status display
4. **Brand portal**: Login, dashboard with campaigns/deliverables, navigation

Note: Stripe webhook handling may require mock webhook events in test mode. Consider using Stripe CLI for triggering test webhooks.

## Out of Scope

- Brand billing / invoicing (Month 3)
- Automatic payout scheduling or rules-based payouts
- Content workflow (draft uploads, approvals — Month 4)
- Deliverable-level compensation tracking
- Payout reporting / export
- Real-time payout status updates (optimistic UI is sufficient)
- Moneybird integration (Month 3)
- In-app notification system (bell icon — later month)

## Further Notes

- No actual payouts should be released until Month 3 when brand billing is live. Month 2 builds the infrastructure. The admin should be able to create and view payouts, but the "Release payout" action could be gated behind a feature flag or simply documented as "don't press this until billing is live."
- Stripe Connect Express onboarding redirects the user to Stripe's hosted page. The return URL and refresh URL need to point to the deployed app (Google Cloud Run from Month 1).
- Consider storing a `stripeConnectAccountId` and `stripeConnectStatus` on the Organization model for creators.
- The brand portal is intentionally minimal — it's a "status page" not a dashboard. Avoid over-building it since more functionality arrives in Months 3-4.
