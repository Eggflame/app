# Product Development Roadmap Q1 + Q2 2026

---

## Month 1: Create a stable base and something to build on

- Tech stack determined
  - Nextjs, RSC, Server Actions, Prisma, MongoDB, Shadcn UI, TailwindCSS, Stripe, Moneybird
  - Github Actions for CI/CD and Docker, VPS and Coolify (TBD) for deployment
  - See: [Config](./tech-stack/config.md), [Database](./tech-stack/database.md), [Docker](./tech-stack/docker.md), [UI Components](./tech-stack/ui.md)
- Authentication (BetterAuth)
  - We need admin access to manage users, organizations and campaigns
  - Creators are invite-only
  - Brands can register themselves but the signup url is hidden and sent to them via email
  - We create an onboarding flow for brands and creators
  - See: [Authentication Feature](./features/authentication.md)
- Basic and usable admin panel
- No deployments yet
- REST API that provides access to the core data models

### Core Data Models

| Model            | Description                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Campaign**     | Represents a marketing campaign, with period, budget, brief, with associated brand and creators                                        |
| **Deliverable**  | Like a LinkedIn post or a newsletter mention, with deadlines, extra instructions etc, with associated campaign and assigned to creator |
| **User**         | For logging in                                                                                                                         |
| **Organization** | Either brand or creator                                                                                                                |
| **Channel**      | Associated with creator, such as LinkedIn, Substack, YouTube - will be used later to collect metrics                                   |

**Questions to clarify:**

1. **Campaign model:** What are the specific states/statuses a campaign can have (e.g., draft, active, completed, cancelled)?
2. **Deliverable model:** What deliverable types are supported initially (LinkedIn post, newsletter mention, etc.)?
3. **Organization model:** Can an organization be both a brand AND a creator, or is it strictly one or the other?
4. **Channel model:** Which channels are supported at launch? Do creators add these themselves or are they auto-discovered?
5. **User roles:** What are the specific user roles/permissions (admin, brand manager, creator)?
6. **Onboarding flow:** What information is collected during brand onboarding vs creator onboarding?

---

## Month 2: Stripe Integration

- Create Stripe payment account
- Map transactions and invoices to Moneybird
- Brand billing setup
- Brands pay via Stripe invoices, where each invoice is associated with a campaign
- Generate invoice for brand from campaign information automatically
- Basic payment tracking in the portal (so the brand can see their invoices)

**Questions to clarify:**

1. **Invoice timing:** When exactly is an invoice generated - at campaign creation, when deliverables are assigned, or on a schedule?
2. **Payment terms:** What are the payment terms (net 30, due on receipt, etc.)?
3. **Moneybird mapping:** What specific data needs to sync between Stripe and Moneybird (customer data, invoice amounts, tax info)?
4. **Currency:** What currency/currencies will be supported?
5. **Invoice line items:** What details appear on the invoice (campaign name, deliverable breakdown, Eggflame fees)?
6. **Failed payments:** What happens when a brand's payment fails?

---

## Month 3: Stripe Payout Handling

- Payout setup for content creators (via a Stripe connected account flow)
- Admin-controlled (manual) release of funds to creators when campaign deliverables are completed
- Basic payout status tracking via the portal (so the creator can see when they will be paid and if they've been paid)

**Questions to clarify:**

1. **Payout timing:** How long after deliverable approval does payout occur (immediately, batched weekly/monthly)?
2. **Connected account onboarding:** What KYC information do creators need to provide for Stripe Connect?
3. **Payout method:** Do creators receive payouts to bank account, debit card, or both?
4. **Fees:** Who pays Stripe's payout fees - Eggflame or the creator?
5. **Hold period:** Is there a hold period before funds can be released (e.g., for refunds/disputes)?
6. **Minimum payout:** Is there a minimum threshold before a payout is triggered?

---

## Month 4: Moving Campaign Processes to the Portal

- Content creator draft copy / link upload
- Brand approval and revision requests
- Comments per deliverable
- Approval unlocks payout eligibility
- Automatic (email) notifications for various things like:
  - Deadlines approaching
  - Payouts being scheduled
  - A draft waiting for approval
  - A deliverable being published

**Questions to clarify:**

1. **Draft format:** What format do creators upload drafts in (plain text, rich text, file attachments like Google Docs)?
2. **Revision limits:** How many revision rounds are allowed per deliverable?
3. **Approval workflow:** Can multiple brand stakeholders approve, or just one designated contact?
4. **Notification preferences:** Can users customize which notifications they receive and via which channel (email, in-app)?
5. **Deadline handling:** What happens when a deadline is missed by a creator?
6. **Comments:** Are comments threaded? Can files be attached to comments?
7. **Published tracking:** How is "published" status determined - manual confirmation, API check, or creator self-reporting?

---

## Month 5: Remove Manual Contract Creation & Chasing Signatures

- Terms & Conditions management
- Acceptance tracking
- Legal-safe audit logging

**Questions to clarify:**

1. **Contract scope:** Are these terms between Eggflame <> Creator, Eggflame <> Brand, or Brand <> Creator?
2. **Contract content:** Will terms be standardized or customizable per campaign?
3. **Signature method:** Is it e-signature (DocuSign-style) or checkbox acceptance?
4. **Versioning:** How are terms versioned when they change? Do users need to re-accept?
5. **Audit log retention:** How long must audit logs be retained for legal compliance?
6. **Jurisdiction:** What jurisdiction's laws govern these agreements?

---

## Month 6: Links and Tracking

- Automatic link generation and click tracking
- Creators get an Eggflame link automatically that redirects to the link supplied by the brand (eggfla.me/abc123)
  - They should be able to supply one general link, or a specific link per deliverable if they want to do their own individual tracking
- Basic analytics in our portal accessible to brands and creators showing CTR

**Questions to clarify:**

1. **Link format:** What is the URL structure (eggfla.me/abc123, eggflame.io/r/abc123)?
2. **Link expiration:** Do links expire after a certain period?
3. **Tracking depth:** What metrics are tracked (clicks, unique clicks, geographic data, referrer)?
4. **UTM parameters:** Are UTM parameters automatically appended to destination URLs?
5. **Analytics retention:** How long is click data retained?
6. **Real-time:** Are analytics real-time or batched?
7. **Brand override:** Can brands provide their own tracking links instead of Eggflame links?

---

## Longer Term

- Metric collection from various channels of a creator to populate a media kit accessible to brands
- Automatic creator pricing based on these metrics
- Provide an (automatic) creator selection flow so brands can select preferred creators, our algorithm suggests suitable creators based on past performance, and we automate creators getting and accepting campaign requests
- Based on the above, we directly present the full price (including our margin) to the brand

**Questions to clarify:**

1. **Metrics scope:** Which metrics will be collected (followers, engagement rate, impressions, clicks, conversions)?
2. **Data sources:** How are metrics collected - API integrations, scraping, creator self-reporting?
3. **Pricing model:** What factors determine automatic pricing (reach, engagement, content type)?
4. **Algorithm criteria:** What inputs does the creator matching algorithm use (niche, past performance, audience demographics)?
5. **Margin structure:** What is Eggflame's margin percentage and how is it calculated?
6. **Creator opt-in:** Can creators opt out of automatic pricing and set their own rates?
7. **Brand budget:** How does the system handle brands with fixed budgets vs flexible budgets?
