# Product

## Product Purpose

Eggflame is an influencer marketing agency for brands in AI, data, and software. This app is its internal operations console, its creator portal and its brand portal. It replaces manual agency toil (invoicing, payout chasing, settlement bookkeeping) with auditable workflows where every money movement traces back to Stripe.

## Product Principles

1. **Financial truth is sacred**: every amount shown must trace to Stripe-verifiable records. Never display derived money numbers that cannot be reproduced.
2. **Lifecycle over freedom**: records move through explicit states with gates. The UI makes the current state and next legal transition obvious rather than offering every action everywhere.
3. **Two expert operators, not a crowd**: optimize for density, scanability, and speed for the two admins who run the business daily. No onboarding theater.
4. **Automate the toil, keep the judgment**: the system prepares and executes money movements, but admins decide (release payouts, sign off deliverables) unless they opt a creator into auto-release.
5. **Admin console first**: new capabilities land for admins before any external audience. Do not build speculative portal affordances into admin surfaces.

## Users and Scope Boundaries

- **Admins (`/admin`, 2 staff)**: primary operators. They create campaigns, invoice brands, approve deliverables, mint tracked links, and release payouts.
- **Creators (`/creator`)**: invite-only via email magic link, then password. They onboard to Stripe Connect, follow their campaigns and deliverable work status, download self-billed invoices for released payouts, and manage their profile and channels.
- **Brands (`/brand`)**: invite-only, with a password login. A brand user sees the brand's campaigns, posts and daily clicks, lists its finalized invoices and pays them on the Stripe-hosted invoice page, and edits its billing details. Brands never see creator payouts, fees or unfiltered clicks. Admins still own the brand record, payment terms and currency.
- **Separate redirect service (`services/redirect/`)**: resolves tracked short links on `go.eggflame.com` with zero cookies, scripts, or request logging so links stay outside ePrivacy consent banners. `eggfla.me` is registered defensively only.
- **Separate accounting service (`Eggflame/accounting`)**: reconciles Stripe invoices, charges, and transfers into Moneybird on an hourly schedule with no shared database.

## Related Documentation

- [`roadmap.md`](./roadmap.md): the order of the work.
- [`decisions.md`](./decisions.md): why the roadmap is in that order, and when it changed, newest first.
- [`agent-visibility-design.md`](./agent-visibility-design.md): agent visibility audits, being designed.
- [`GLOSSARY.md`](./GLOSSARY.md): canonical domain terms and banned synonyms.
- [`domain/`](./domain/): domain rules and lifecycles ([`billing.md`](./domain/billing.md), [`campaigns.md`](./domain/campaigns.md), [`self-billed-invoices.md`](./domain/self-billed-invoices.md), [`stripe-connect.md`](./domain/stripe-connect.md), [`tracked-links.md`](./domain/tracked-links.md), [`api.md`](./domain/api.md)).
