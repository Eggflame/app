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
