---
name: Interface design decisions
description: Comprehensive UI/UX decisions for the Eggflame platform gathered during design interview (April 2026)
type: project
---

## Overall Direction

- **Aesthetic**: Clean & professional, Linear Dashboard as north star
- **Theme**: Light + dark mode with toggle
- **Principle**: Clarity above all — every screen immediately understandable, no cognitive load
- **Brand**: Existing logo + colors (see logo_dark.svg in components/shared/brand/)

## App Structure

- **Unified app** with role-based views (admin, brand, creator)
- **Layout**: Left sidebar + top bar (breadcrumbs/actions/user menu)
- **Sidebar**: Simplified version for brands/creators (fewer items, same component)
- **Marketing site**: Separate (different repo/domain) — this app is portal-only

## Admin Sidebar Navigation (feature-grouped)

- Dashboard
- Campaigns (campaigns + deliverables)
- Brands (organizations of type brand)
- Creators (organizations of type creator)
- Finance (payouts + billing)
- Settings

## Key Page Patterns

- **Data tables**: Advanced — column filtering, multi-select bulk actions, column visibility toggles, export
- **Campaign list (admin)**: Table/data grid (sortable, filterable, dense)
- **Campaign detail**: Overview at top (brand, dates, budget, brief) + deliverables list below (dedicated page, not inline)
- **Detail/edit forms**: Full page navigation (not modals or slide-overs)
- **Finance views**: Summary level (campaign totals, budget/spent/remaining, payout status per creator) — not transaction logs
- **Admin home**: TBD — needs decision on whether to lead with campaign overview, metrics dashboard, or action queue
- **Empty states**: Illustrated with custom graphics, helpful copy, and CTAs

### Page composition

- **Lean pages**: Files under `src/app/` are for data fetching and computation only. Presentational JSX and pure helpers live in components (`features/<feature>/components/` for domain UI) or pure modules (`features/<feature>/display.ts`), composed by the page.
- **Shared detail primitives** (`src/components/shared/admin/shared/`):
  - `DetailHeader` — avatar initials + title + optional `StatusBadge` + `subtitle` slot + optional `actions` slot. Used by the campaign, invoice, and payout detail pages.
  - `DetailRow` — the `<dl>` grid row (label left, value right) inside detail section cards.
  - `EntityHeader` is a separate, simpler header (`name`/`type`/`createdAt`) for list/card surfaces — not interchangeable with `DetailHeader`.

### Micro-typography scale (settlement / lifecycle UI)

To stop the drift between `text-[9px]`/`text-[10px]`/`text-[11px]`/`text-xs` and
two tracking values, the campaign settlement + lifecycle components use exactly
three small tiers:

- **Section eyebrow** — always the shared `SectionLabel` component
  (`text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground`).
  Every section heading (Brief, Money in, Deliverables, Money out, Settlement
  progress) uses it; do not hand-roll an uppercase label.
- **Micro chip / marker** — `text-[10px]` (timeline step-number marker, the
  "Action needed" chip). This is the only place `text-[10px]` is allowed.
- **Meta / data text** — `text-xs` (12px) for all secondary lines (sublines,
  amounts detail, hints). Avatar initials keep `text-[11px]` purely to fit the
  circle; that is a sizing exception, not a text tier.

**Why:** one predictable ladder keeps the dense settlement view legible.
**How to apply:** reach for `SectionLabel` + `text-xs` first; only chips/markers
may use `text-[10px]`. Propose a new tier explicitly rather than adding a stray
`text-[Npx]`.

## Brand Portal

- Minimal status page feel — clean, simple: campaigns, what's happening, what you owe
- Read-only in early months, expanding with content workflow in Month 4

## Creator Portal

- Balanced: equal weight to tasks, earnings, and campaign context
- Stripe Connect embedded in onboarding but non-blocking — dashboard prompt if incomplete

## Interactions & Patterns

- **Onboarding**: Multi-step wizard for both brands and creators
- **User/invite creation (admin)**: Quick create (email + role), detail later
- **Content review (Month 4)**: Threaded comments per deliverable (GitHub PR review style)
- **Notifications**: Bell icon with dropdown in top bar
- **Real-time**: Optimistic UI updates on actions, no websockets needed
- **Stripe Connect UX**: In onboarding wizard + accessible in settings + dashboard reminder if incomplete

**Why:** Consistent design direction prevents ad-hoc decisions and scope creep during implementation.
**How to apply:** Reference these decisions when building any new page or component. Propose deviations explicitly rather than drifting.
