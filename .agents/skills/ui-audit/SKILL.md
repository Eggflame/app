---
name: ui-audit
description: Audit the Eggflame app's pages the way people use them — accessibility (axe on every page, keyboard, zoom, both themes), Lighthouse best practices, page weight, and the security headers of the deployed app. Run after changes to the layouts, navigation, shared UI components, theme or fonts, in a full housekeeping pass, or when asked for an audit.
---

# UI audit

Housekeeping reviews the code, and the `sandbox` skill looks at one change.
This audit goes over many pages at once with tools, so it isn't part of
every change. Run it:

- after changes to the shell around every page (`src/app/admin/layout.tsx`,
  `src/app/brand/layout.tsx`, `src/app/creator/layout.tsx`,
  `src/components/shared/navigation/`, `src/components/ui/`,
  `src/app/globals.css`, fonts),
- in a full housekeeping pass over the whole repo,
- when asked for an audit.

Fix what's small and clearly better. Anything bigger becomes an issue (see
"Tracking work in GitHub issues" in eggflame-guidelines), one per problem.

## Setup

Start this worktree's sandbox (`sandbox` skill) and read `baseUrl` and
`seeded` from `.sandbox/demo.json`. Keep all output in the scratchpad, not
the repo.

Audit as each persona: `admin` for `/admin` (the dashboard, campaigns,
brands, creators, invoices, payouts, notifications, settings, and a
detail page of each with the `seeded` ids), `brand` for `/brand` (the
dashboard, campaigns and one campaign, invoices, settings). The sandbox
has no creator persona: to audit `/creator`, add one first as the
`sandbox` skill says. Add the pages without a login: `/login`,
`/forgot-password` and the API reference at `/api/v0`.

## The checks

### 1. Accessibility: axe on every page

Lighthouse runs only part of axe, and gives a page 100 that still has
serious axe violations. Run all of axe with [axe-check.ts](axe-check.ts),
once per persona, every route in one call:

```sh
pnpm exec tsx .agents/skills/ui-audit/axe-check.ts <abs out dir> admin \
  /admin /admin/campaigns /admin/campaigns/<seeded.campaignId> /admin/payouts
```

It opens each page logged in, waits until it's ready (as `sandbox:shots`
does), loads axe-core from cdnjs into it and prints the violations as
`<impact> <rule> <selectors>`. A violation in the sidebar or header shows
on every page: report it once.

Tools catch about a third of the problems, so also check by hand, in a
`runFlow` script or the browser:

- **Keyboard only:** Tab through each page: every link, button and menu
  reachable in a sensible order, focus visible, Escape closes dialogs,
  sheets, popovers and menus, focus goes back to what opened them. Data
  tables navigate with `onRowClick`: can a keyboard user open a row?
- **Zoom and width:** `sandbox:shots` already fails on sideways scrolling
  at 375px. Also look at 200% zoom on desktop: nothing cut off or
  overlapping, sticky footers included.
- **Both themes:** `sandbox:shots` takes light and dark; look at both.
  Text on `muted`, the status tints (`warning-tint`, `success-tint`,
  `destructive-tint`) and `primary-text` are where contrast goes wrong
  first.
- **Meaning:** one `<h1>` per page, headings in order, buttons and icon
  buttons with a name (an `aria-label` or `sr-only` text), form fields
  with a `<label>` (a placeholder is not a label), tables with header
  cells, link text that makes sense on its own, a status never shown by
  colour alone (`DESIGN.md`).

### 2. Best practices and weight: Lighthouse

Lighthouse needs the session cookie as a header:

```sh
node -e 'const c=require("./.sandbox/demo.json").personas.admin.cookie;
  console.log(JSON.stringify({Cookie:`${c.name}=${c.value}`}))' > <dir>/headers.json
npx -y lighthouse@12 <baseUrl>/admin --quiet \
  --chrome-flags="--headless=new" --extra-headers=<dir>/headers.json \
  --only-categories=accessibility,best-practices,performance \
  --output=json --output-path=<dir>/admin.json </dev/null
```

Check `finalDisplayedUrl` in the report: a redirect to `/login` means the
cookie didn't take. Read the failing audits, not just the scores.

- **Performance scores from the sandbox are rough:** it is a local build
  with fake services, and under `--dev` they mean nothing. Use the report for what doesn't depend on the build: images without a
  size or at the wrong size (`next/image` handles both), a page that loads
  a big client bundle it doesn't use (the Plate editor or `recharts` on a
  page that could load them dynamically, a `"use client"` higher up than
  needed), requests repeated on every navigation.
- `valid-source-maps` and `bf-cache` fail in dev mode; ignore them.

### 3. Security headers

They come from `headers()` in `next.config.ts`, so the local app has them
too, but check the deployed ones:

```sh
curl -sI https://dev.eggflame.com/login
curl -sI https://app.eggflame.com/login
curl -sI http://app.eggflame.com/login
```

Look for `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options` and a
`Content-Security-Policy`, and no `X-Powered-By`; `http://` should
redirect to `https://`. `next.config.ts` sets all of these but the CSP
(HSTS for one year, without `includeSubDomains`). A CSP is a
change to propose in an issue, not to make in an audit: Stripe's hosted
pages and Connect onboarding, the Scalar API reference and the Plate
editor all need to keep working with it.

## Gotchas

- Page changes animate in (`src/components/shared/page-transition.tsx`).
  The sandbox's browser asks for reduced motion, but Lighthouse doesn't: a
  `color-contrast` failure on a heading or card there may be the fade
  caught midway. Check it with axe before reporting it.
- The sandbox stops after 5 idle minutes, and `next start` logs nothing per
  request. For a long audit, start it with `SANDBOX_IDLE_MINUTES=60 pnpm
  sandbox start`. An audit that suddenly fails to connect: `pnpm sandbox
  start` again (ids change on a restart: read `demo.json` again).
- A route opened as the wrong persona is a 404 or a redirect, which
  `axe-check.ts` would audit as if it were the page. Check each persona's
  routes with `sandbox:shots` first; it fails on both.

## Report

A short table per persona and page: axe violations by impact, Lighthouse
accessibility and best-practices scores. Then the findings grouped by
check, each with the page, what's wrong and why it matters. Say what you
fixed, which issues you opened, and what needs a decision.
