# Eggflame

Eggflame is a marketing agency that organizes influencer marketing campaigns for brands in the AI, data, and software field. This platform structures, simplifies, and automates the processes around running campaigns, including payment handling, contracts, pricing, campaign structure, and analytics.

---

## What This App Does

Eggflame connects brands with content creators (influencers) to run structured marketing campaigns. The platform serves three primary user types:

- **Brands** - Companies looking to promote their products/services through influencer marketing
- **Creators** - Content creators who produce sponsored content (LinkedIn posts, newsletter mentions, YouTube videos, etc.)
- **Admins** - Eggflame staff who manage the platform, campaigns, and financial operations

### Core Workflows

1. **Campaign Management** - Admins create campaigns for brands with budgets, briefs, and timelines. Admins assign creators to campaigns and define deliverables.

2. **Content Workflow** - Creators upload draft content for brand review. Brands can approve or request revisions. Comments and feedback happen directly in the platform.

3. **Payment Handling** - Brands pay via Stripe invoices. Eggflame pays creators via Stripe Connect when deliverables are approved.

4. **Link Tracking** - Creators receive unique Eggflame tracking links (e.g., eggfla.me/abc123) that redirect to brand URLs, enabling click-through analytics.

5. **Contract Management** - Digital terms and conditions with acceptance tracking and audit logging for legal compliance.

---

## Tech Stack

### Frontend

- **Next.js** - React framework with React Server Components
- **TailwindCSS** - Utility-first CSS framework
- **Shadcn UI** - Component library
- **React Hook Form** - Form handling

### Backend

- **Next.js Server Actions** - Server-side logic
- **Prisma** - Database ORM
- **MongoDB** - Primary database
- **Hono** - API framework
- **Zod** - Validation
- **@hono/zod-openapi** - OpenAPI documentation
- **@scalar/hono-api-reference** - Documentation UI

### Authentication

- **BetterAuth** - Authentication library

### Payments & Accounting

- **Stripe** - Payment processing and invoicing
- **Stripe Connect** - Creator payout handling
- **Moneybird** - Accounting and bookkeeping integration

### DevOps

- **Docker** - Containerization
- **GitHub Actions** - CI/CD pipeline

### Testing

- **Vitest** - Unit-test runner for pure modules. Run with `pnpm test` (or `pnpm test:watch` while iterating). Tests live alongside source as `*.test.ts`/`*.test.tsx` and can import via the `@/*` and `@/generated/*` path aliases.

---

## Development Roadmap

See [`docs/roadmap.md`](docs/roadmap.md) for the detailed Q1 + Q2 2026 development plan.
