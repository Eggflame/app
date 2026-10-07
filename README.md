# Eggflame

Eggflame is a marketing agency that organizes influencer marketing campaigns for brands in the AI, data, and software field. This app is the internal operations console used to run that business.

---

## What This App Does Today

Eggflame today is an **ops console for Eggflame staff** plus a **creator app**. Creators log in at `/creator` to set up payouts, follow their campaigns and payouts, and manage their settings. Brands do not have a portal; admins operate the platform on their behalf.

Logged-in users are **Admins** (Eggflame staff, `/admin`) and **Creators** (`/creator`).

### Implemented Workflows

1. **Campaign Management** — Admins create campaigns for brands, add creator line items (description + amount), set a platform fee, and transition campaigns through a strict `draft → active → completed` lifecycle.

2. **Brand Invoicing** — On campaign activation, a Stripe Invoice is created on the brand's Stripe Customer for `sum(lineItems) + platformFeeAmount`. Optionally auto-finalized per brand setting. Status is tracked via Stripe webhooks.

3. **Creator Payouts** — One pending `Payout` row per line item is seeded at activation. On release (manual or auto), Eggflame creates a Stripe Transfer to the creator's Connect account, with full multi-currency settlement (brand currency → EUR → creator currency) read back from Stripe `BalanceTransaction` / `destination_payment` for reproducible margin tracking.

4. **Self-Billed Invoices** — On each successful payout, a self-billed invoice is issued on the creator's connected account for tax/proof-of-expense purposes.

5. **Notifications** — In-app notifications for admins covering invoice paid / past due, transfer failed, self-billing failed, creator verified.

For what is planned but not built (content workflow, link tracking, contracts, the brand portal), see the [Roadmap](#roadmap) below.

---

## Tech Stack

### Frontend

- **Next.js 16** (App Router, React Server Components, Turbo)
- **React 19**
- **TailwindCSS** — utility-first CSS
- **shadcn/ui** + **Radix UI** + **Base UI** — component primitives
- **React Hook Form** + **Zod** — forms and validation
- **TanStack Table** — data tables
- **nuqs** — URL query-state for filters

### Backend

- **Next.js Server Actions** via **next-safe-action** — all mutations
- **Prisma 6** — ORM
- **MongoDB** — primary database
- **Zod** — input validation

### Authentication

- **Better Auth** — email/password + magic-link plumbing, sessions, admin plugin, organization plugin

### Payments

- **Stripe Invoicing** — brand-side billing
- **Stripe Connect** — creator payouts (Transfers) and self-billed invoices on connected accounts

### Email

- **React Email** (templates) + **Scaleway SDK** (transactional send in prod; logger mock in dev)

### Tooling

- **Biome** — lint + format (2-space indent)
- **Vitest** — unit tests live alongside source as `*.test.ts`. Run with `pnpm test`.
- **Pino** — structured server logging (`src/lib/logger.ts`)
- **pnpm** — package manager

### DevOps

- **Docker** — containerization (`Dockerfile`, `docker-compose.yml`)

---

## Roadmap

Merged from the original Q1 + Q2 2026 plan. Checked items are built; unchecked items are open. Several open items depend on a brand portal, which does not exist yet.

### Foundation

- [x] Tech stack: Next.js (RSC + server actions), Prisma, MongoDB, shadcn/ui, Tailwind, Stripe; Docker, deployed to Google Cloud Run
- [x] Authentication (Better Auth): admin console for managing users, organizations, and campaigns. Creators are invite-only via magic link and land in the creator app
- [x] Admin panel over the core data models:
  - **Campaign**: a marketing campaign with budget, brief, platform fee, an associated brand, and creator line items
  - **CampaignLineItem**: one creator's engagement within a campaign (description + amount)
  - **Deliverable**: the delivery sign-off per line item; gates the creator's payout
  - **Organization**: brand, creator, or the Eggflame platform itself (sibling `Brand` / `Creator` / `Platform` rows)
  - **Channel**: a creator's social channel (LinkedIn, Substack, YouTube, ...), the future hook for metric collection
- ~~REST API over the core data models~~ Dropped: all mutations go through server actions; there is no public API
- [x] Creator onboarding: invite by email, set a password, connect Stripe from the creator app
- [ ] Brand self-signup via a hidden URL shared by email, plus an onboarding flow for brands (depends on the brand portal)
- [ ] Map transactions and invoices to Moneybird for accounting

### Payments and billing

- [x] Creator payout setup via a Stripe Connect onboarding flow (admin shares a stable onboarding link)
- [x] Admin-controlled release of funds, gated on deliverable sign-off and invoice payment, with optional auto-release per creator
- [x] Brand billing via Stripe invoices: one invoice per campaign, generated automatically from campaign data (line items + platform fee), paid through the Stripe-hosted invoice page
- [x] Self-billed creator invoices issued automatically per released payout (proof of expense, EU reverse-charge aware)
- [ ] Payment tracking in the portal for brands: invoice list and status, instead of only the Stripe-hosted page and email
- [x] Payout tracking in the portal for creators: when they will be paid and whether they have been, instead of only the payout email and their Stripe Express dashboard

### Campaign processes in the portal

- [x] Approval (admin sign-off on deliverables) unlocks payout eligibility
- [x] Notifications, current scope: admin in-app (invoice paid / past due, transfer failed, self-billing failed, creator verified) and a payout-released email to creators
- [ ] Creator draft copy / link upload per deliverable
- [ ] Brand approval and revision requests, with threaded comments per deliverable
- [ ] Automatic email notifications beyond payouts: deadline approaching, payout scheduled, draft waiting for approval, deliverable published

### Contracts

Goal: remove manual contract creation and signature chasing.

- [ ] Terms & conditions management
- [ ] Acceptance tracking
- [ ] Legal-safe audit logging

### Links and tracking

- [ ] Automatic short link generation: creators get a redirect link (e.g. `go.eggflame.com/abc123`) pointing at the brand-supplied URL, either one general link or one per deliverable for individual tracking (`eggfla.me` is registered defensively only, nothing is served on it)
- [ ] Click tracking on those redirects
- [ ] CTR analytics in the portal, accessible to both brands and creators

### Longer term

- [ ] Metric collection from a creator's channels to populate a media kit accessible to brands
- [ ] Automatic creator pricing based on those metrics
- [ ] Automated creator selection: brands pick preferred creators, an algorithm suggests suitable ones from past performance, and campaign requests go out and get accepted without manual matchmaking
- [ ] Built on the above: present the full price (including Eggflame's margin) directly to the brand
