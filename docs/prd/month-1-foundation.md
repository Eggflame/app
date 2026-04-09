# PRD: Month 1 — Foundation & Core Data Models

> **Implementation notes (April 2026):**
>
> - Server actions live in `src/features/*/actions/` (not `src/actions/`)
> - Action client is at `src/lib/safe-action.ts` with 6 client variations
> - Deployment is Docker → Google Cloud Run (not VPS/Coolify)
> - Brand signup is via a hidden URL (`/brand-signup`), not invite-only
> - Folder structure differs from original spec — see `docs/tech-stack.md` for current layout

## Problem Statement

Eggflame's founder currently manages all creator marketing campaigns manually — using email, spreadsheets, and manual processes to coordinate between technical brands and content creators. This manual work is time-consuming and unsustainable as the business grows. There is no centralized system to manage campaigns, track deliverables, manage users/organizations, or provide visibility to brands and creators.

The platform needs a stable technical foundation: authentication, core data models, an admin panel for the founder to manage operations, onboarding flows for brands and creators, and a REST API for external integrations and internal tooling.

## Solution

Build the Eggflame platform foundation as a Next.js application with:

1. **Authentication system** (BetterAuth) supporting email/password login, magic link-based invites, and role-based access (admin vs user roles)
2. **Core data models** (Campaign, Deliverable, Organization, Channel, User) in MongoDB via Prisma
3. **Admin panel** with full CRUD operations on all entities, using advanced data tables
4. **Onboarding wizards** for brands (company info + billing details) and creators (profile + channels + Stripe Connect placeholder)
5. **REST API** (Hono + zod-openapi inside Next.js) with API key authentication, providing CRUD access to all core models
6. **Transactional emails** for invite and password reset flows
7. **Rate limiting** on auth and API endpoints
8. **Structured logging** from day one
9. **Deployment** to Google Cloud Run via Docker

## User Stories

1. As an admin, I want to log in with email and password, so that I can access the admin panel securely
2. As an admin, I want to create an organization (brand or creator type), so that I can set up a new client in the system
3. As an admin, I want to invite a user to an organization via magic link email (with an optional auto-invite checkbox), so that they can onboard themselves
4. As an admin, I want to view all campaigns in a sortable, filterable data table, so that I can quickly find and manage campaigns
5. As an admin, I want to create a campaign with a name, brand association, period, budget, and brief, so that I can set up new marketing engagements
6. As an admin, I want to optionally assign creators to a campaign at creation time, so that I can start building the campaign team
7. As an admin, I want to define deliverables for a campaign (type, deadline, assigned creator, instructions) after the campaign is created, so that I can break work into trackable units
8. As an admin, I want to see a dedicated campaign detail page showing overview info and a list of deliverables, so that I can manage all aspects of a campaign in one place
9. As an admin, I want to update campaign status (Draft → Active → Completed), so that I can track campaign lifecycle
10. As an admin, I want full CRUD on all entities (campaigns, deliverables, organizations, users, channels), so that I can manage the entire system
11. As an admin, I want to view all organizations in a data table with filtering by type (brand/creator), so that I can manage brands and creators separately
12. As an admin, I want to view all users with their organization associations, so that I can manage access
13. As an admin, I want advanced data table features (column filtering, multi-select bulk actions, column visibility toggles, export), so that I can work efficiently with large datasets
14. As a brand user, I want to receive an magic link invite email and complete onboarding (set password, enter company info, provide billing details), so that I can access the platform
15. As a creator user, I want to receive an magic link invite email and complete onboarding (set password, enter profile info, add my channels with URLs and metadata, see Stripe Connect placeholder), so that I'm ready for campaigns
16. As a brand user, I want to reset my password via email, so that I can regain access if I forget it
17. As a creator user, I want to add channels (LinkedIn, Substack, YouTube, etc.) with URLs and metadata (follower count, content type), so that brands can understand my reach
18. As an API consumer, I want to authenticate with an API key, so that I can access campaign data programmatically
19. As an API consumer, I want CRUD endpoints for all core models (campaigns, deliverables, organizations, users, channels), so that I can integrate with external tools
20. As an API consumer, I want paginated responses with cursor or offset pagination, so that I can efficiently retrieve large datasets
21. As an API consumer, I want auto-generated OpenAPI documentation, so that I can understand available endpoints and generate clients
22. As an admin, I want rate limiting on auth and API endpoints, so that the system is protected from abuse
23. As a developer, I want structured logging throughout the application, so that I can debug issues and monitor system health
24. As a developer, I want the application deployed to Google Cloud Run via Docker, so that it's accessible on a public URL for webhooks and user access

## Implementation Decisions

### Data Models

- **User**: Managed by BetterAuth. Roles: `admin` and `user`. 1:1 relationship with Organization.
- **Organization**: Uses BetterAuth organization plugin. Type discriminator field: `brand` or `creator`. Shared base fields plus type-specific fields (brands: billing info; creators: channel associations).
- **Campaign**: Fields include name, brand (Organization reference), start/end dates, budget, brief/description (rich text). Status enum: `Draft`, `Active`, `Completed`.
- **Deliverable**: Fields include type (LinkedIn post, newsletter mention, YouTube video, etc.), deadline, assigned creator (Organization reference), instructions/notes. Status enum defined for full lifecycle: `Pending`, `Draft`, `Submitted`, `Revision`, `Approved`, `Published`. Only a subset used in Month 1.
- **Channel**: Associated with creator organizations. Fields: type (LinkedIn, Substack, YouTube, etc.), URL, metadata (follower count, content type, etc.).

### Architecture

- **Frontend**: Next.js with React Server Components and Server Actions for the admin panel and onboarding flows
- **REST API**: Hono mounted at `/api/*` via Next.js catch-all route handler. Uses zod-openapi for request/response validation and automatic OpenAPI spec generation
- **API Authentication**: Static API keys per integration
- **Database**: MongoDB via Prisma (TypeScript config at `prisma.config.ts`, using `db:push` not migrations)
- **Auth**: BetterAuth with email/password for direct signups, magic link for invite-based signups. Password is set during onboarding after magic link verification.
- **Email**: Scaleway SDK in production, logger mock in development. Templates in `src/emails/`
- **Deployment**: Docker → Google Cloud Run

### Navigation & Layout

- Sidebar + top bar layout
- Admin sidebar (feature-grouped): Dashboard, Campaigns (campaigns + deliverables), Brands, Creators, Finance (placeholder), Settings
- Full-page forms for create/edit operations
- Advanced data tables with column filtering, bulk actions, column visibility, export

### Invite Flow

1. Admin creates an Organization (brand or creator type) with basic info
2. Admin invites a user to join the organization — optional auto-send checkbox (default: unchecked)
3. System sends magic link email to the invited user
4. User verifies magic link, is directed to the onboarding wizard
5. Onboarding wizard: set password → role-specific steps (brand: company info + billing; creator: profile + channels + Stripe placeholder)
6. User lands on their minimal dashboard (Month 1 = onboarding complete state, no portal dashboard yet)

### Brand Onboarding Steps

1. Set password
2. Company information (name, website, industry, contact details)
3. Billing details (billing contact, address — preparing for Stripe in Month 3)

### Creator Onboarding Steps

1. Set password
2. Profile information (name, bio, expertise areas)
3. Add channels (type, URL, metadata)
4. Stripe Connect placeholder (informational — "You'll set up payments here later")

## Testing Decisions

Tests should verify external behavior — what the user sees and can do — not implementation details. Good tests:

- Navigate as a real user would
- Assert on visible outcomes (text on screen, redirects, data in tables)
- Don't test internal state or implementation

### Modules to test:

1. **Auth + invite flow**: Login, magic link invite receipt and verification, password setup, role-based redirect (admin → admin panel, user → onboarding/dashboard)
2. **REST API endpoints**: CRUD operations via HTTP requests, pagination, filtering, API key authentication, error responses for invalid keys
3. **Campaign + deliverable logic**: Campaign creation, status transitions (Draft → Active → Completed), deliverable creation within campaigns, status assignments
4. **Admin CRUD operations**: Creating/editing/deleting campaigns, organizations, users, deliverables, channels via the admin panel UI

## Out of Scope

- Brand/creator portal dashboards (Month 1 delivers onboarding only; portal views come later)
- Payment processing (Stripe Connect, billing, payouts — Months 2-3)
- Content workflow (draft uploads, approvals, revisions — Month 4)
- Real-time updates / websockets
- Dark mode implementation (defined as a requirement but can ship after Month 1 foundation)
- Marketing website (separate repo/domain)
- Notification system (bell icon, in-app notifications — later months)
- Link tracking / analytics

## Further Notes

- The deliverable status enum is intentionally defined with the full Month 4 lifecycle (`Pending → Draft → Submitted → Revision → Approved → Published`) even though only a subset is used in Month 1. This avoids schema changes later.
- "No deployments" in the original roadmap means no production users — the app will be deployed to Google Cloud Run by end of Month 1 to prepare for Stripe webhooks in Month 2.
- The admin home page (what the admin sees on login) is an open design decision. Options: campaign overview, metrics dashboard, or action queue. To be decided after the first pages are built and tested with the client.
- Transactional emails (invite + password reset) should be built with the existing email infrastructure (Scaleway + templates in `src/emails/`).
- Rate limiting is needed on auth endpoints and the REST API to prevent abuse, even at low volume.
