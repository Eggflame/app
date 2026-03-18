# Eggflame

Eggflame is a marketing agency that organizes influencer marketing campaigns for brands in the AI, data, and software field. This platform structures, simplifies, and automates the processes around running campaigns, including payment handling, contracts, pricing, campaign structure, and analytics.

---

## What This App Does

Eggflame connects brands with content creators (influencers) to run structured marketing campaigns. The platform serves three primary user types:

- **Brands** - Companies looking to promote their products/services through influencer marketing
- **Creators** - Content creators who produce sponsored content (LinkedIn posts, newsletter mentions, YouTube videos, etc.)
- **Admins** - Eggflame staff who manage the platform, campaigns, and financial operations

### Core Workflows

1. **Campaign Management** - Brands create campaigns with budgets, briefs, and timelines. Admins assign creators to campaigns and define deliverables.

2. **Content Workflow** - Creators upload draft content for brand review. Brands can approve or request revisions. Comments and feedback happen directly in the platform.

3. **Payment Handling** - Brands pay via Stripe invoices. Creators receive payouts via Stripe Connect when deliverables are approved.

4. **Link Tracking** - Creators receive unique Eggflame tracking links (e.g., eggfla.me/abc123) that redirect to brand URLs, enabling click-through analytics.

5. **Contract Management** - Digital terms and conditions with acceptance tracking and audit logging for legal compliance.

---

## Features

### Phase 1: Foundation (Month 1)

- **Authentication** - Role-based access with invite-only creator registration and hidden brand signup
- **Admin Panel** - Management interface for users, organizations, and campaigns
- **Core Data Models:**
  - **Campaign** - Marketing campaigns with period, budget, brief, brand, and creators
  - **Deliverable** - Individual content pieces (posts, mentions) with deadlines and instructions
  - **User** - Authentication and profile management
  - **Organization** - Brand or creator entities
  - **Channel** - Creator platforms (LinkedIn, Substack, YouTube) for future metrics

### Phase 2 Payouts (Month 2)

- Stripe Connect for creator payouts
- Admin-controlled fund release on deliverable completion
- Creator payout status tracking

### Phase 3: Billing (Month 3)

- Stripe payment integration
- Automatic invoice generation from campaign data
- Moneybird accounting sync
- Brand payment tracking portal

### Phase 4: Workflow (Month 4)

- Draft upload and review system
- Brand approval and revision requests
- Comments per deliverable
- Automatic email notifications (deadlines, approvals, payouts)

### Phase 5: Contracts (Month 5)

- Terms & Conditions management
- Digital acceptance tracking
- Legal-safe audit logging

### Phase 6: Analytics (Month 6)

- Automatic tracking link generation (eggfla.me/abc123)
- Click-through rate analytics
- Brand and creator analytics dashboards

### Future Roadmap

- Automatic metric collection from creator channels
- Media kit generation for creators
- Algorithmic creator pricing based on performance metrics
- Automated creator selection and matching for brands
- Dynamic campaign pricing with margin calculation

---

## Tech Stack

### Frontend

- **Next.js** - React framework with React Server Components
- **TailwindCSS** - Utility-first CSS framework
- **Shadcn UI** - Component library

### Backend

- **Next.js Server Actions** - Server-side logic
- **Prisma** - Database ORM
- **MongoDB** - Primary database

### Authentication

- **BetterAuth** - Authentication library

### Payments & Accounting

- **Stripe** - Payment processing and invoicing
- **Stripe Connect** - Creator payout handling
- **Moneybird** - Accounting and bookkeeping integration

### DevOps

- **Docker** - Containerization
- **GitHub Actions** - CI/CD pipeline
- **VPS + Coolify** - Deployment infrastructure (TBD)

---

## Getting Started

_Documentation coming soon_

---

## Project Structure

```
.
├── README.md           # This file
├── docs/
│   └── roadmap.md      # Detailed development roadmap
└── ...
```

---

## Development Roadmap

See [`docs/roadmap.md`](docs/roadmap.md) for the detailed Q1 + Q2 2026 development plan.
