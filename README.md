# Eggflame

Internal operations console (`/admin`) and creator portal (`/creator`) for Eggflame, an influencer marketing agency for brands in AI, data, and software.

## Workflows

1. **Campaign Management**: Admins create campaigns for brands, add creator line items, set a percentage or flat platform fee, and move campaigns through `draft -> active -> completed` (plus cancellation and archiving).
2. **Brand Invoicing**: Draft campaigns keep a synced Stripe draft invoice. Activation finalizes and sends the invoice on the brand's Stripe Customer.
3. **Creator Payouts & Self-Billed Invoices**: Deliverable sign-off and brand invoice payment gate payout release (manual or auto-release per creator). Releasing a payout transfers funds via Stripe Connect and issues a self-billed invoice on the creator's connected account.
4. **Tracked Short Links**: Per-deliverable short links on `go.eggflame.com` with bot-filtered total and daily click counts, resolved by the standalone service in `services/redirect/`.
5. **Creator Portal & Public API**: Creators onboard to Stripe Connect, track payouts, and download self-billed invoices at `/creator`. Organizations read their scoped data through the read-only REST API at `/api/v0`.

## Tech Stack

- **App**: Next.js 16 (App Router, React Server Components, next-safe-action), React 19, Tailwind CSS v4, shadcn/ui, Plate (rich text), Hono (`/api/v0`)
- **Data & Auth**: MongoDB with Prisma 6, Better Auth
- **Payments & Email**: Stripe (Invoicing, Connect v2, Webhooks), Scaleway TEM
- **Testing & Tooling**: Vitest, Playwright (full local sandbox with in-memory MongoDB and fake Stripe), Biome, pnpm
- **Deployment**: Docker on Google Cloud Run (app and `services/redirect/`)

## Documentation

- [`docs/PRODUCT.md`](./docs/PRODUCT.md): product purpose, principles, and scope boundaries.
- [`docs/roadmap.md`](./docs/roadmap.md): the order of the work, and [`docs/decisions.md`](./docs/decisions.md): the reasons for it.
- [`docs/agent-visibility-design.md`](./docs/agent-visibility-design.md): agent visibility audits, being designed.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): canonical domain terminology and banned synonyms.
- [`docs/domain/`](./docs/domain/): domain decisions, lifecycles, and invariants:
  - [`billing.md`](./docs/domain/billing.md)
  - [`campaigns.md`](./docs/domain/campaigns.md)
  - [`self-billed-invoices.md`](./docs/domain/self-billed-invoices.md)
  - [`stripe-connect.md`](./docs/domain/stripe-connect.md)
  - [`tracked-links.md`](./docs/domain/tracked-links.md)
  - [`api.md`](./docs/domain/api.md)
- [`docs/engineering/`](./docs/engineering/): engineering conventions ([`frontend.md`](./docs/engineering/frontend.md), [`testing.md`](./docs/engineering/testing.md), [`rich-text.md`](./docs/engineering/rich-text.md), [`releasing.md`](./docs/engineering/releasing.md)) and [`DESIGN.md`](./DESIGN.md).
