# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Eggflame admins (2 staff)**, the primary operators. They run the agency's day-to-day operations: creating campaigns, invoicing brands, signing off deliverables, releasing payouts. Desktop, long table-heavy work sessions.
- **The developer** builds and maintains the app part-time but is not the primary operator.
- **Creators** log in to the creator app at `/creator` (invited by email, magic link then password). They set up payouts through Stripe Connect, see their campaigns and the status of each deliverable (Pending, Processing, Paid), download self-billed invoices for released payouts, and edit their own profile, channels and password.
- **Brands are managed entities, not users.** They have no portal or account; they touch the system only through the Stripe-hosted invoice page and transactional email.

## Product Purpose

Eggflame is a marketing agency that runs influencer campaigns for brands in the AI, data, and software space. This app is its internal ops console: it replaces manual agency toil (invoicing, payout chasing, settlement bookkeeping) with automated, auditable workflows. Success means the two admins can run more campaigns with less manual work and every money movement is reproducible after the fact.

## Positioning

Not a product for sale — an in-house tool encoding Eggflame's specific agency model, which no off-the-shelf tool covers end-to-end: one Stripe invoice per campaign on the brand side, per-line-item Stripe Connect transfers on the creator side, full multi-currency settlement (brand currency → EUR → creator currency) read back from Stripe for reproducible margin tracking, and automatic EU-reverse-charge-aware self-billed invoices per payout.

## Operating Context

- Campaigns follow a strict `draft → active → completed` lifecycle. Activation triggers brand invoicing and seeds pending payouts; deliverable sign-off plus invoice payment gates payout release (manual or auto-release per creator).
- Stripe is the financial backbone (Invoicing, Connect, webhooks); Scaleway sends transactional email in prod.
- Admins live in tables and lifecycle states; in-app notifications surface financial events (invoice paid/past due, transfer failed, self-billing failed, creator verified).
- Tracked short links on `go.eggflame.com` (redirect + click tracking per deliverable) are in active development.

## Capabilities and Constraints

- **Admin console plus creator app**: `/admin/*` for staff (`requireAdmin()`), `/creator/*` for creators (`requireCreator()`, server actions on `creatorActionClient`). There is no brand portal yet.
- `Organization` is polymorphic via sibling models (`Brand`/`Creator`/`Platform` by `organizationId`) — no `type` discriminator; Stripe/billing/tax fields live on the siblings.
- `Campaign.platformFeeAmount` is a flat cents amount in campaign currency, never a percentage.
- All mutations go through next-safe-action server actions.
- Public REST API (decided 2026-10, issue #341): read-only, for brand and creator organizations, served at `/api/v0`. It ships without a design partner, for positioning. `v0` means the shape can change without notice until a real consumer exists; a stable `/api/v1` follows then. Organizations manage their own API keys in portal Settings. The API and the key backend are built first; the key UI ships with the portals. Until then the endpoints and docs are public and the docs say keys come with the portals. This reverses the earlier decision to drop the REST API.
- MongoDB via Prisma with `db:push` — no migrations.
- Terminology: brands and creators are "organizations", never "users".
- **Trajectory**: the creator app covers onboarding and payout visibility. A brand portal is on the roadmap but later.
- Open product facts: Moneybird accounting integration, contracts scope, automated creator matching/pricing (roadmap, undecided timing).

## Brand Commitments

All binding (confirmed 2026-08):

- **Name**: Eggflame; short-link domain `go.eggflame.com` (`eggfla.me` registered defensively, nothing built on it).
- **Visual identity**: the incumbent design system documented in `DESIGN.md` — warm-neutral surfaces with the single "Ember" orange-red accent (`oklch(0.62 0.2 36.18)`), Blinker (headings) / Inter (UI) / Geist Mono (tabular data), small radii, tonal-first elevation, light-first with full dark parity.
- **Voice/personality**: calm, precise, trustworthy financial tooling — never a consumer-marketing look.

## Evidence on Hand

- `README.md` — implemented workflows and the merged Q1+Q2 2026 roadmap (checked = built).
- `docs/domain/` — billing, campaigns, self-billed invoices, Stripe Connect, tracked links.
- `DESIGN.md` — full incumbent design-system record (tokens + prose); `docs/engineering/frontend.md`, `rich-text.md`, `testing.md`.
- Brand assets: `src/app/icon.svg`, `public/static/`.
- No marketing evidence (testimonials, case studies, pricing) exists and none is needed — internal tool.

## Product Principles

1. **Financial truth is sacred** — every amount shown must trace to Stripe-verifiable records; never display derived money numbers that can't be reproduced.
2. **Lifecycle over freedom** — records move through explicit states with gates; the UI should make the current state and the next legal transition obvious, not offer every action everywhere.
3. **Two expert operators, not a crowd** — optimize for density, scanability, and speed for admins who use it daily; no onboarding theater.
4. **Automate the toil, keep the judgment** — the system prepares and executes money movements, but admins decide (release payouts, sign off deliverables) unless they've opted into auto-release.
5. **Admin console first** — new capability lands for admins before any external audience; don't design speculative portal affordances into admin surfaces.

## Accessibility & Inclusion

WCAG AA contrast (4.5:1 body text) is a stated commitment of the design system in both themes; `prefers-reduced-motion` collapses all animation globally. No additional product-specific requirements established.
