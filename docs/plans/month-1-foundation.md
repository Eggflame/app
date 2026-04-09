# Plan: Month 1 — Foundation & Core Data Models

> Source PRD: `docs/prd/month-1-foundation.md`

> **Implementation notes (April 2026):**
>
> - Auth uses magic links (not OTP) for invite-based signups — 7-day expiry
> - Action client at `src/lib/safe-action.ts` with 6 variations (actionClient, sessionActionClient, authActionClient, brandActionClient, creatorActionClient, adminActionClient)
> - Actions colocated in `src/features/*/actions/` not `src/actions/`
> - Brand signup via hidden URL `/brand-signup`, not invite-only
> - Deployment: Docker → Google Cloud Run

## Architectural decisions

Durable decisions that apply across all phases:

- **Auth**: BetterAuth with email/password for admin/brand login, magic link for invite-based creator signups (7-day expiry). Roles: `admin`, `user`. Password set during onboarding after magic link verification.
- **Database**: MongoDB via Prisma (TypeScript config at `prisma.config.ts`, `db:push` not migrations)
- **Schema models**: User (BetterAuth-managed), Organization (brand/creator discriminator), Campaign (Draft/Active/Completed), Deliverable (Pending/Draft/Submitted/Revision/Approved/Published — full enum from day one), Channel (type/URL/metadata)
- **REST API**: Hono mounted at `/api/*` via Next.js catch-all route handler, zod-openapi for validation + OpenAPI spec generation, static API key auth
- **Frontend**: Next.js with RSC + Server Actions. Sidebar + top bar layout. Full-page forms for create/edit.
- **Email**: Scaleway SDK in prod, logger mock in dev. Templates in `src/emails/`
- **Navigation (admin)**: Dashboard, Campaigns, Brands, Creators, Finance (placeholder), Settings
- **Deployment**: Docker → Google Cloud Run

---

## Phase 1: Auth & Login

**User stories**: US 1, 22, 23

### What to build

Admin can log in with email and password and access the admin panel. Auth endpoints are rate-limited. Structured logging is active throughout the application. This is the minimum viable shell — a working login that redirects to an empty admin layout with sidebar navigation.

### Acceptance criteria

- [ ] Admin can log in with email/password and see the admin layout (sidebar + top bar)
- [ ] Invalid credentials show an error message
- [ ] Auth endpoints are rate-limited (returns 429 on excessive attempts)
- [ ] Structured logging captures auth events
- [ ] Unauthenticated users are redirected to the login page

---

## Phase 2: Core Data Models & Admin CRUD

**User stories**: US 2, 10, 11, 12

### What to build

All core data models (Organization, Campaign, Deliverable, Channel) are defined in Prisma and pushed to MongoDB. Admin can perform full CRUD on all entities through the admin panel — create, read, update, and delete organizations (with brand/creator type), campaigns, deliverables, users, and channels. Each entity has a list page and create/edit forms.

### Acceptance criteria

- [ ] Prisma schema defines Organization, Campaign, Deliverable, Channel models with all fields from the PRD
- [ ] Admin can create an organization with type (brand or creator)
- [ ] Admin can create, edit, and delete campaigns, deliverables, channels, and users
- [ ] Organization list page shows all organizations with type filtering (brand/creator)
- [ ] User list page shows users with their organization associations
- [ ] All CRUD operations persist to MongoDB

---

## Phase 3: Admin Data Tables

**User stories**: US 4, 13

### What to build

Replace basic list pages with advanced data tables featuring column sorting, column filtering, multi-select bulk actions, column visibility toggles, and data export. All entity list pages (campaigns, organizations, users, deliverables, channels) use this shared data table infrastructure.

### Acceptance criteria

- [ ] All entity list pages use sortable, filterable data tables
- [ ] Column filtering works (text, select, date range as appropriate)
- [ ] Multi-select with bulk action bar (e.g., bulk delete)
- [ ] Column visibility toggles let admin show/hide columns
- [ ] Export functionality (CSV) works for each table
- [ ] Tables handle empty states gracefully

---

## Phase 4: Campaign Management

**User stories**: US 5, 6, 7, 8, 9

### What to build

Full campaign lifecycle management. Admin creates campaigns with name, brand association, period, budget, and brief. Creators can be optionally assigned at creation time. Deliverables are defined within campaigns (type, deadline, assigned creator, instructions). A dedicated campaign detail page shows overview info and a list of deliverables. Campaign status transitions (Draft → Active → Completed) are managed by the admin.

### Acceptance criteria

- [ ] Admin can create a campaign with all required fields (name, brand, dates, budget, brief)
- [ ] Admin can optionally assign creators to a campaign at creation
- [ ] Admin can add deliverables to a campaign (type, deadline, creator, instructions)
- [ ] Campaign detail page shows overview and deliverable list
- [ ] Admin can transition campaign status: Draft → Active → Completed
- [ ] Invalid status transitions are prevented

---

## Phase 5: Invite & Onboarding (Brand)

**User stories**: US 3, 14, 16

### What to build

Admin invites a brand user to an organization via magic link email (with optional auto-send checkbox). The invited user receives the magic link, verifies it, and enters the brand onboarding wizard: set password → company information → billing details. Password reset via email is also available. After onboarding, the user lands on a minimal "onboarding complete" state.

### Acceptance criteria

- [ ] Admin can invite a user to a brand organization with optional auto-send
- [ ] magic link invite email is sent and received
- [ ] User verifies magic link and is directed to the onboarding wizard
- [ ] Brand onboarding wizard: set password → company info → billing details
- [ ] User can reset their password via email
- [ ] After onboarding, user sees a minimal dashboard/complete state
- [ ] Role-based redirect works (admin → admin panel, user → onboarding/dashboard)

---

## Phase 6: Invite & Onboarding (Creator)

**User stories**: US 3, 15, 17

### What to build

Same invite flow as brands, but the creator onboarding wizard has different steps: set password → profile information (name, bio, expertise) → add channels (type, URL, metadata like follower count) → Stripe Connect placeholder (informational step). Creators can add multiple channels during onboarding.

### Acceptance criteria

- [ ] Admin can invite a user to a creator organization
- [ ] Creator onboarding wizard: set password → profile info → add channels → Stripe placeholder
- [ ] Creator can add multiple channels with type, URL, and metadata
- [ ] Stripe Connect placeholder step shows informational message
- [ ] After onboarding, creator sees a minimal dashboard/complete state

---

## Phase 7: REST API

**User stories**: US 18, 19, 20, 21

### What to build

Hono-based REST API at `/api/*` with API key authentication. CRUD endpoints for all core models (campaigns, deliverables, organizations, users, channels). Paginated responses with cursor or offset pagination. Auto-generated OpenAPI documentation. Rate limiting on API endpoints.

### Acceptance criteria

- [ ] API key authentication works (valid key → access, invalid/missing → 401)
- [ ] CRUD endpoints exist for campaigns, deliverables, organizations, users, channels
- [ ] Responses are paginated (cursor or offset)
- [ ] OpenAPI spec is auto-generated and accessible
- [ ] API endpoints are rate-limited
- [ ] Error responses follow a consistent format

---

## Phase 8: Deployment

**User stories**: US 24

### What to build

Dockerize the application and deploy to Google Cloud Run. The app is accessible on a public URL, ready for Stripe webhooks in Month 2.

### Acceptance criteria

- [ ] Dockerfile builds the Next.js application successfully
- [ ] Application deploys to Google Cloud Run
- [ ] App is accessible on a public URL
- [ ] Environment variables are configured in Cloud Run
- [ ] Health check endpoint responds correctly
