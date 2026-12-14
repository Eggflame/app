# Eggflame

The operations console and creator portal of Eggflame, an influencer marketing agency for brands in AI, data and software.

- **Admins** (`/admin`) run campaigns, invoice brands and pay creators.
- **Creators** (`/creator`) connect a Stripe account, follow their payouts and download their self-billed invoices.
- **Organizations** read their own data through the read-only REST API at `/api/v0`.

Real money moves through Stripe. Read [`SECURITY.md`](./SECURITY.md) before you test anything, and never test against production data or real Stripe accounts.

## What it does

1. **Campaigns**: An admin creates a campaign for a brand, adds creator line items and sets a percentage or flat platform fee. A campaign moves `draft -> active -> completed`, and can be cancelled or archived.
2. **Brand invoices**: Each draft campaign keeps a Stripe draft invoice in sync. Activation finalizes the invoice and sends it to the brand.
3. **Creator payouts**: A payout is released when the brand has paid and the deliverable is signed off, by hand or automatically per creator. The release transfers funds through Stripe Connect and issues a self-billed invoice on the creator's connected account.
4. **Tracked links**: Each deliverable gets a short link on `go.eggflame.com`. The redirect service in `services/redirect/` resolves it and counts clicks, without bots, in total and per day.

## Quick start

You need Node.js 26 (see `.node-version`) and pnpm.

The fastest way to see the app is the sandbox. It builds this checkout, seeds fake data and fakes Stripe. It needs no `.env`, no MongoDB and no Stripe account.

```sh
pnpm install
pnpm db:generate
pnpm sandbox start          # add --dev for hot reload, --keys for the keys in .env.local
```

To run against your own database and Stripe test account instead:

```sh
docker compose up -d        # MongoDB as a single-node replica set
cp env.example .env         # then fill in the values; the comments explain each one
pnpm dev
```

The redirect service is a separate package with its own lockfile. See [`services/redirect/`](./services/redirect/).

## Commands

| Command | What it does |
| --- | --- |
| `pnpm verify` | The check command: Prisma client, lint, typecheck and unit tests. Work is done when it passes. |
| `pnpm test` | Unit tests. No database, Stripe or network needed. |
| `pnpm test:integration` | Server actions, database code and webhooks against an in-memory MongoDB and the fake Stripe. |
| `pnpm test:e2e` | The Playwright suite. |
| `pnpm sandbox shots` | Screenshots of any routes at desktop and phone size, in light and dark. |
| `pnpm build` | Production build. |

[`docs/engineering/testing.md`](./docs/engineering/testing.md) explains every test tier.

## Tech stack

- **App**: Next.js 16 (App Router, React Server Components, next-safe-action), React 19, Tailwind CSS v4, shadcn/ui, Plate (rich text), Hono (`/api/v0`)
- **Data and auth**: MongoDB with Prisma 6, Better Auth
- **Payments and email**: Stripe (Invoicing, Connect v2, webhooks), Scaleway TEM
- **Testing and tooling**: Vitest, Playwright, Biome, knip, pnpm
- **Deployment**: Docker on Google Cloud Run, for the app and `services/redirect/`

## Project layout

| Path | Contents |
| --- | --- |
| `src/features/<feature>/` | Domain code: database access, Stripe calls, webhooks, server actions and UI. |
| `src/app/` | Pages. They only fetch and compute. |
| `src/api/` | The public REST API. |
| `src/lib/` | Infrastructure: Prisma, Stripe, logging, money helpers. |
| `services/redirect/` | The short link redirect service. |
| `tests/` | Integration, end-to-end, contract and sandbox tooling. |
| `docs/` | Product, domain and engineering decisions. |

## Shipping

A merge to `main` deploys only the devserver. Production deploys only from a published GitHub release. See [`docs/engineering/releasing.md`](./docs/engineering/releasing.md).

## Documentation

- [`AGENTS.md`](./AGENTS.md): conventions and rules for everyone who works here, human or agent. Start here before you change code.
- [`docs/PRODUCT.md`](./docs/PRODUCT.md): product purpose, principles and scope.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): canonical domain terms and banned synonyms.
- [`docs/roadmap.md`](./docs/roadmap.md): the order of the work, and [`docs/decisions.md`](./docs/decisions.md): the reasons for it.
- [`docs/agent-visibility-design.md`](./docs/agent-visibility-design.md): agent visibility audits, being designed.
- [`docs/domain/`](./docs/domain/): domain decisions, lifecycles and invariants:
  [`billing.md`](./docs/domain/billing.md),
  [`campaigns.md`](./docs/domain/campaigns.md),
  [`self-billed-invoices.md`](./docs/domain/self-billed-invoices.md),
  [`stripe-connect.md`](./docs/domain/stripe-connect.md),
  [`tracked-links.md`](./docs/domain/tracked-links.md),
  [`api.md`](./docs/domain/api.md).
- [`docs/engineering/`](./docs/engineering/): engineering conventions:
  [`frontend.md`](./docs/engineering/frontend.md),
  [`testing.md`](./docs/engineering/testing.md),
  [`rich-text.md`](./docs/engineering/rich-text.md),
  [`logging.md`](./docs/engineering/logging.md),
  [`previews.md`](./docs/engineering/previews.md),
  [`releasing.md`](./docs/engineering/releasing.md).
  Design tokens live in [`DESIGN.md`](./DESIGN.md).
