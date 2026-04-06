# Tech Stack & Folder Structure

## Tech Stack

### Framework & Runtime

- **Next.js 16** — App Router, Turbopack for dev server
- **Node.js 22 LTS** — current LTS line
- **pnpm** — package manager
- **TypeScript** — strict mode
- **Docker** — multi-stage build, `standalone` output mode for minimal image → Google Cloud Run

### UI & Styling

- **shadcn/ui** — Radix-based component primitives (src/components/ui/)
- **Tailwind CSS** — utility-first styling
- **Lucide React** — icon library
- **sonner** — toast notifications

### Data & State

- **MongoDB** — database
- **Prisma** — ORM, TypeScript config (`prisma.config.ts`), `db:push` (no migrations), custom output to `generated/`
- **React context + hooks** — client-side state (no Zustand/Jotai)
- **RSC + Server Actions** — server-state fetching and mutations (no TanStack Query/SWR)
- **next-safe-action** — universal Server Action wrapper with auth/validation middleware
- **React Hook Form + Zod** — form handling and validation
- **TanStack Table** — headless data tables (sorting, filtering, pagination, column visibility)

### Auth

- **BetterAuth** — email/password for admin, OTP for invite-based signups
- **Middleware + per-action checks** — Next.js middleware for route-level RBAC, next-safe-action middleware for action-level auth
- **Roles**: `admin`, `user` (with organization type discriminating brand vs creator)

### API

- **Hono** — REST API at `/api/*` via Next.js catch-all route handler
- **zod-openapi** — validation + auto-generated OpenAPI spec
- **Static API key auth** — for external API consumers
- **Shared Zod schemas** — defined once in `src/features/*/schemas/`, used in both Server Actions and Hono routes

### Integrations

- **Stripe** (official `stripe` npm package) — Connect Express (creator payouts), Invoicing (brand billing), webhooks
- **Google Cloud Storage** (`@google-cloud/storage`) — file uploads via Server Action → GCS SDK, signed URLs for secure access
- **Scaleway SDK** — transactional email in production
- **React Email** — email templates as React components (`src/emails/`)
- **Google Cloud Scheduler** — cron for deadline reminder jobs (hits API endpoint on Cloud Run)

### Rich Text

- **Tiptap** — headless ProseMirror-based editor for threaded comments (bold, italic, links, lists)

### Dates

- **date-fns** — modular, tree-shakeable date utilities

### Logging

- **Pino** — structured JSON logger (`src/lib/logger.ts`)

### Testing

- **Playwright** — e2e tests only, port 3001, single worker, `DISABLE_RATE_LIMIT=true`

### Environment

- **No env validation library** — direct `process.env` access
- **Biome** — linting and formatting (2-space indent, unused imports are errors)

---

## Folder Structure

```
app/
├── (auth)/                          # Auth routes (no portal layout)
│   ├── login/page.tsx
│   └── onboarding/
│       ├── layout.tsx               # Progress bar
│       ├── password/page.tsx
│       ├── profile/page.tsx
│       ├── channels/page.tsx        # Creator-only step
│       └── stripe/page.tsx          # Creator-only step
│
├── admin/                           # Admin portal (prefix-based)
│   ├── layout.tsx                   # Admin sidebar + top bar
│   ├── page.tsx                     # Admin root (no /admin/dashboard)
│   ├── campaigns/
│   │   ├── page.tsx                 # Campaign list + data table
│   │   ├── new/page.tsx             # Create campaign
│   │   └── [id]/
│   │       ├── page.tsx             # Campaign detail
│   │       └── edit/page.tsx        # Edit campaign
│   ├── brands/
│   │   ├── page.tsx                 # Brand list
│   │   └── [id]/page.tsx            # Brand detail
│   ├── creators/
│   │   ├── page.tsx                 # Creator list
│   │   └── [id]/page.tsx            # Creator detail
│   ├── finance/
│   │   ├── page.tsx                 # Finance overview
│   │   ├── payouts/page.tsx         # Global payouts table
│   │   └── invoices/page.tsx        # Global invoices table
│   └── settings/page.tsx
│
├── dashboard/                       # Shared dashboard (parallel routes)
│   ├── layout.tsx
│   ├── @creator/page.tsx            # Creator dashboard slot
│   ├── @brand/page.tsx              # Brand dashboard slot
│   └── default.tsx                  # Fallback
│
├── creator/                         # Creator portal (prefix-based)
│   ├── layout.tsx                   # Creator sidebar + top bar
│   ├── my-campaigns/
│   │   ├── page.tsx                 # Creator's campaigns
│   │   └── [id]/page.tsx            # Campaign detail (read-only + deliverable workflow)
│   ├── payouts/page.tsx             # Creator's payouts
│   ├── notifications/page.tsx       # Full notification history
│   └── settings/page.tsx
│
├── brand/                           # Brand portal (prefix-based)
│   ├── layout.tsx                   # Brand sidebar + top bar
│   ├── my-campaigns/
│   │   ├── page.tsx                 # Brand's campaigns
│   │   └── [id]/page.tsx            # Campaign detail (review deliverables)
│   ├── invoices/page.tsx            # Brand's invoices
│   ├── notifications/page.tsx       # Full notification history
│   └── settings/page.tsx
│
├── api/
│   └── [...route]/route.ts          # Hono catch-all (composes feature routes)
│
├── layout.tsx                       # Root layout
└── not-found.tsx

src/
├── features/                        # Feature-based domain modules
│   ├── campaigns/
│   │   ├── db.ts                    # Prisma queries for campaigns
│   │   ├── api.ts                   # Hono route definitions
│   │   ├── actions/                 # next-safe-action Server Actions
│   │   │   ├── create-campaign.ts
│   │   │   ├── update-campaign.ts
│   │   │   └── transition-status.ts
│   │   ├── schemas/                 # Zod schemas (shared by actions + API)
│   │   │   └── campaign.ts
│   │   └── components/              # Feature-specific UI
│   │       ├── campaign-form.tsx
│   │       ├── campaign-table.tsx
│   │       └── campaign-detail.tsx
│   ├── deliverables/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   │   ├── submit-draft.ts
│   │   │   ├── transition-status.ts
│   │   │   └── upload-file.ts       # Server Action → GCS
│   │   ├── schemas/
│   │   └── components/
│   │       ├── deliverable-workflow.tsx
│   │       └── submission-form.tsx
│   ├── organizations/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   ├── schemas/
│   │   └── components/
│   ├── users/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   │   └── invite-user.ts
│   │   ├── schemas/
│   │   └── components/
│   ├── channels/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   ├── schemas/
│   │   └── components/
│   ├── payouts/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   │   ├── release-payout.ts
│   │   │   └── retry-payout.ts
│   │   ├── schemas/
│   │   └── components/
│   │       ├── payout-table.tsx
│   │       └── payout-status.tsx
│   ├── invoices/
│   │   ├── db.ts
│   │   ├── api.ts
│   │   ├── actions/
│   │   ├── schemas/
│   │   └── components/
│   ├── comments/
│   │   ├── db.ts
│   │   ├── actions/
│   │   ├── schemas/
│   │   └── components/
│   │       ├── comment-thread.tsx
│   │       └── comment-editor.tsx   # Tiptap editor
│   ├── notifications/
│   │   ├── db.ts
│   │   ├── actions/
│   │   │   ├── mark-read.ts
│   │   │   └── update-preferences.ts
│   │   ├── schemas/
│   │   └── components/
│   └── webhooks/
│       └── stripe.ts                # Stripe webhook handler (shared across payout/invoice events)
│
├── components/                      # Shared UI components
│   ├── ui/                          # shadcn/ui primitives
│   │   ├── button.tsx
│   │   ├── input.tsx
│   │   ├── dialog.tsx
│   │   ├── dropdown-menu.tsx
│   │   ├── table.tsx
│   │   └── ...
│   ├── data-table.tsx               # Reusable TanStack Table wrapper
│   ├── sidebar.tsx
│   ├── top-bar.tsx
│   ├── notification-bell.tsx
│   ├── status-badge.tsx
│   └── progress-steps.tsx           # Onboarding wizard progress bar
│
├── lib/                             # Shared utilities & singletons
│   ├── auth.ts                      # BetterAuth config + helpers
│   ├── prisma.ts                    # Prisma client singleton
│   ├── stripe.ts                    # Stripe client singleton
│   ├── gcs.ts                       # GCS client + signed URL helpers
│   ├── logger.ts                    # Pino structured logger
│   ├── rate-limit.ts                # Rate limiter
│   └── safe-action.ts              # next-safe-action client with auth middleware
│
├── emails/                          # React Email templates
│   ├── invite-otp.tsx
│   ├── payout-initiated.tsx
│   ├── payout-completed.tsx
│   ├── payout-failed.tsx
│   ├── deadline-reminder.tsx
│   ├── revision-requested.tsx
│   ├── draft-submitted.tsx
│   ├── deliverable-approved.tsx
│   ├── deliverable-published.tsx
│   └── new-comment.tsx
│
└── middleware.ts                     # Route-level RBAC

generated/                           # Prisma client output
├── prisma/
│   └── ...

prisma/
├── schema.prisma                    # Prisma schema
└── ...

prisma.config.ts                     # Prisma TypeScript config

docs/
├── prd/                             # Product requirement documents
├── plans/                           # Implementation plans
└── features/                        # Feature documentation

e2e/                                 # Playwright tests
├── auth.spec.ts
├── campaigns.spec.ts
├── deliverables.spec.ts
├── payouts.spec.ts
├── invoices.spec.ts
├── comments.spec.ts
└── notifications.spec.ts

Dockerfile
playwright.config.ts
biome.json
tailwind.config.ts
tsconfig.json
package.json
```

---

## Key Patterns

### Server Action pattern (universal)

All actions use next-safe-action with auth middleware:

```
src/features/{feature}/actions/{action-name}.ts
→ imports schema from src/features/{feature}/schemas/
→ uses safe-action client from src/lib/safe-action.ts
→ calls db functions from src/features/{feature}/db.ts
```

### API route pattern

Feature-aligned Hono routes composed in catch-all:

```
src/features/{feature}/api.ts → exports Hono sub-app
app/api/[...route]/route.ts → composes all feature routes
```

### Data flow

```
Page (RSC) → src/features/{feature}/db.ts → Prisma → MongoDB
Mutation → next-safe-action → src/features/{feature}/actions/ → db.ts → Prisma
API → Hono → zod-openapi validation → db.ts → Prisma
Webhook → Hono → src/features/webhooks/stripe.ts → db.ts
```
