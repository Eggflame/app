---
version: alpha
name: Eggflame
description: >-
  Design system for the Eggflame admin platform. A calm, professional,
  data-dense productivity UI built on shadcn/ui (radix-vega) and Tailwind v4,
  with a warm orange-red brand accent, an Inter/Blinker/Geist Mono type stack,
  soft neutrals, small radii, and subtle elevation. Light theme is canonical;
  a class-based dark theme (next-themes) mirrors every token.
colors:
  # Base surfaces & text (light theme — canonical)
  background: "oklch(0.975 0.002 90)"
  foreground: "oklch(0.207 0.004 48.53)"
  card: "oklch(0.995 0.001 90)"
  card-foreground: "oklch(0.207 0.004 48.53)"
  popover: "oklch(1 0 0)"
  popover-foreground: "oklch(0.207 0.004 48.53)"
  surface: "oklch(0.965 0.002 90)"
  # Brand
  primary: "oklch(0.62 0.2 36.18)"
  primary-foreground: "oklch(1 0 0)"
  # Neutrals
  secondary: "oklch(0.965 0.001 90)"
  secondary-foreground: "oklch(0.207 0.004 48.53)"
  muted: "oklch(0.965 0.001 90)"
  muted-foreground: "oklch(0.45 0.02 260)"
  accent: "oklch(0.965 0.001 90)"
  accent-foreground: "oklch(0.207 0.004 48.53)"
  # Semantic status
  destructive: "oklch(0.6 0.18 25)"
  destructive-foreground: "oklch(1 0 0)"
  success: "oklch(0.62 0.12 162)"
  success-foreground: "oklch(1 0 0)"
  warning: "oklch(0.72 0.13 68)"
  warning-foreground: "oklch(0.207 0.004 48.53)"
  info: "oklch(0.58 0.15 260)"
  info-foreground: "oklch(1 0 0)"
  # Lines & focus (alpha-tinted)
  border: "oklch(0.15 0.005 48 / 0.08)"
  input: "oklch(0.15 0.005 48 / 0.12)"
  ring: "oklch(0.62 0.2 36.18)"
  # Data visualisation
  chart-1: "oklch(0.62 0.2 36.18)"
  chart-2: "oklch(0.556 0.055 245.31)"
  chart-3: "oklch(0.907 0.145 94.75)"
  chart-4: "oklch(0.861 0 89.88)"
  chart-5: "oklch(0.207 0.004 48.53)"
  # Sidebar / navigation shell
  sidebar: "oklch(0.99 0.001 90)"
  sidebar-foreground: "oklch(0.207 0.004 48.53)"
  sidebar-primary: "oklch(0.62 0.2 36.18)"
  sidebar-primary-foreground: "oklch(1 0 0)"
  sidebar-accent: "oklch(0.965 0.001 90)"
  sidebar-accent-foreground: "oklch(0.207 0.004 48.53)"
  sidebar-border: "oklch(0.15 0.005 48 / 0.08)"
  sidebar-ring: "oklch(0.62 0.2 36.18)"
typography:
  brand-display:
    fontFamily: Blinker
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.03em
  heading-lg:
    fontFamily: Blinker
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.025em
  heading-md:
    fontFamily: Blinker
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  title:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: -0.011em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.011em
    fontFeature: '"cv11", "ss01"'
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.011em
    fontFeature: '"cv11", "ss01"'
  label-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1
  label-caps:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0.05em
  mono:
    fontFamily: Geist Mono
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  none: 0px
  sm: 2px
  md: 4px
  lg: 6px
  xl: 10px
  2xl: 14px
  3xl: 18px
  4xl: 22px
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  control-height: 36px
  card-padding: 24px
  card-gap: 24px
  dialog-padding: 24px
  dialog-gap: 20px
components:
  button-default:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 36px
    padding: 0 16px
  button-default-hover:
    backgroundColor: "oklch(0.62 0.2 36.18 / 0.8)"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 36px
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    rounded: "{rounded.md}"
    height: 36px
  button-ghost:
    backgroundColor: transparent
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: 36px
  button-destructive:
    backgroundColor: "oklch(0.6 0.18 25 / 0.1)"
    textColor: "{colors.destructive}"
    rounded: "{rounded.md}"
    height: 36px
  input-field:
    backgroundColor: transparent
    textColor: "{colors.foreground}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 36px
    padding: 4px 10px
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.xl}"
    padding: 24px
  dialog:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.popover-foreground}"
    rounded: "{rounded.xl}"
    padding: 24px
  badge:
    backgroundColor: transparent
    textColor: "{colors.foreground}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.4xl}"
    height: 16px
    padding: 2px 6px
  table-head:
    backgroundColor: "oklch(0.965 0.001 90 / 0.3)"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label-caps}"
    height: 44px
  table-cell:
    textColor: "{colors.foreground}"
    typography: "{typography.body-md}"
    height: 48px
    padding: 8px 12px
---

# Eggflame Design System

## Overview

Eggflame is an **admin-only productivity platform** for managing brand ↔ creator
campaigns, invoices, and payouts. The interface personality is **calm, precise,
and professional** — it should feel like trustworthy financial tooling, not a
consumer marketing app. The target audience is internal operators who spend long
sessions reading tables, reconciling numbers, and moving records through
lifecycle states, so the design prioritises **legibility, information density,
and quiet confidence** over decoration.

The atmosphere is warm-neutral rather than clinical: soft off-white surfaces, a
single warm orange-red brand accent used sparingly, and restrained motion.
Nothing should shout. Color, weight, and elevation are spent deliberately — the
accent marks the one primary action per view, status hues carry meaning, and
everything else recedes into a comfortable neutral field. When a specific rule
isn't defined, default to the more understated, lower-contrast, more spacious
choice.

The system ships **light-first with full dark-mode parity**. Dark mode is
class-based (`next-themes`, `attribute="class"`, `defaultTheme="system"`); every
token below has a `.dark` counterpart in `globals.css`. All color values are
authored in **oklch** for perceptual consistency across both themes.

## Colors

The palette is a warm-neutral foundation with one evocative accent and a
four-hue semantic status set. Roles map directly to shadcn/ui token names.

- **Primary — Ember (`oklch(0.62 0.2 36.18)`):** A warm orange-red, the sole
  brand accent. Reserved for the single most important action per screen, focus
  rings, active navigation, and the first data-series color. Never use it as a
  large fill or for decoration.
- **Foreground — Ink (`oklch(0.207 0.004 48.53)`):** Near-black warm charcoal
  for body text and headings; the same value backs `secondary`/`accent`
  foregrounds.
- **Background — Warm Paper (`oklch(0.975 0.002 90)`):** A soft off-white page
  field, warmer than pure white. **Card / Popover** sit *above* it at near-white
  (`0.995`–`1.0`) so containers read as gently raised.
- **Surface (`oklch(0.965 0.002 90)`):** A subtle recessed neutral shared by
  `secondary`, `muted`, and `accent` — used for inset panels, hover fills, and
  quiet chrome.
- **Muted Foreground (`oklch(0.45 0.02 260)`):** A cool slate for captions,
  metadata, table headers, and placeholder text.
- **Status hues:** `destructive` warm red, `success` green, `warning` amber,
  `info` blue. Each has a paired `-foreground`. In UI they most often appear as
  **soft tints** (the color at 10–15% alpha with the color itself as text), not
  saturated fills — see Components.
- **Border / Input (`oklch(... / 0.08)` and `/ 0.12`):** Lines are alpha-tinted
  ink, never solid gray, so they stay quiet on any surface. In dark mode they
  become alpha-tinted white.
- **Charts:** `chart-1` is the brand Ember; `chart-2`–`chart-5` add a muted blue,
  warm yellow, light gray, and ink for categorical series.

Dark theme keeps identical hue roles at inverted lightness: background
`oklch(0.145 0.004 48)`, cards/popovers slightly lifted (`0.2`–`0.24`), primary
unchanged so the brand accent stays constant across themes.

## Typography

Three families, each with a clear job:

- **Blinker (`--font-brand`, weight 600 only):** The display/heading voice.
  Applied to `h1`–`h3` with progressively tighter tracking (h1 `-0.03em`, h2
  `-0.025em`, h3 `-0.02em`) and tight leading. Gives headings a distinct,
  slightly condensed brand character against the neutral body.
- **Inter (`--font-sans`):** The workhorse for all UI and body text. Body copy
  runs at `line-height: 1.5`, `letter-spacing: -0.011em`, with
  `font-feature-settings: "cv11", "ss01"` enabled for cleaner numerals and
  single-storey glyphs. The default control/UI size is **14px (`text-sm`)**;
  long-form body is 16px.
- **Geist Mono (`--font-mono`):** Tabular/technical data — IDs, amounts, code,
  timestamps.

The scale is deliberately small and dense. Card and dialog titles are **16px
`title`** (medium/semibold), table headers are **12px `label-caps`** (uppercase,
`tracking-wider`, muted), and badges/metadata use **12px `label-sm`**. Avoid
introducing large hero type; hierarchy comes from weight, color, and the
Blinker/Inter contrast rather than size jumps.

## Layout

The app is a **sidebar shell + main content** admin layout driven by container
queries rather than fixed breakpoints (components use `@container` scopes, e.g.
`@container/card-header`). Content is organised into **cards and tables** as the
primary containers.

Spacing follows a **4px base unit** (`--spacing: 0.25rem`), yielding the standard
Tailwind scale. Common rhythms:

- **Cards:** 24px internal padding (`py-6`) with 24px gaps (`gap-6`); a compact
  `size="sm"` variant drops to 16px.
- **Dialogs:** 24px padding, 20px gaps, `sm:max-w-md`.
- **Tables:** dense — 44px header rows, 48px body rows, 12px horizontal cell
  padding.
- **Controls:** default height **36px** (`h-9`); inputs pad `4px 10px`.

Group related items into a single card with generous internal padding; separate
unrelated groups with whitespace rather than heavy dividers.

## Elevation & Depth

Depth is **tonal first, shadow second**. Containers separate from the page mainly
by sitting at a lighter tone than the warm-paper background, reinforced by
alpha-tinted borders. Shadows are soft, low-opacity, and layered:

```
--shadow-xs: 0 1px 2px oklch(0 0 0 / 0.04);
--shadow-sm: 0 1px 3px oklch(0 0 0 / 0.06), 0 1px 2px oklch(0 0 0 / 0.04);
--shadow-md: 0 4px 6px oklch(0 0 0 / 0.06), 0 2px 4px oklch(0 0 0 / 0.04);
--shadow-lg: 0 10px 15px oklch(0 0 0 / 0.08), 0 4px 6px oklch(0 0 0 / 0.04);
```

Elevation ladder:

- **Inputs & outline controls:** `shadow-xs` (a hairline lift).
- **Cards:** `shadow-md`, easing to `shadow-lg` on hover over 150ms.
- **Dialogs / modals:** `shadow-2xl` plus a `bg-black/60` overlay with an
  optional `backdrop-blur-sm`.

In dark mode the four shadow tokens are re-declared at heavier opacities
(0.2–0.4) since low-alpha black reads weakly on dark surfaces.

## Shapes

Corners are **small and consistent** — modern but engineered, never bubbly. The
base radius is `--radius: 0.375rem` (6px), with a computed scale:

- `sm` 2px, `md` 4px, `lg` 6px (base), `xl` 10px, `2xl` 14px, `3xl` 18px,
  `4xl` 22px, `full` 9999px.

Conventions:

- **Controls (buttons, inputs, selects):** `rounded-md` (4px) — the default.
- **Cards & dialogs:** `rounded-xl` (10px).
- **Badges & pills, avatars, toggles:** `rounded-4xl` / `rounded-full`.

Don't mix radii arbitrarily within one composition — controls stay at `md`,
containers at `xl`, pills fully round.

## Components

All components are shadcn/ui (`radix-vega` style, `neutral` base), built with the
`cn()` helper, `data-slot` attributes, and CVA variant maps kept in dedicated
`*-variants.ts` files. Icons are **lucide-react**, auto-sized by their container
(`size-4` in buttons, `size-3` in badges).

- **Buttons:** `rounded-md`, `text-sm font-medium`, default height 36px (`xs`
  24 / `sm` 32 / `lg` 40 / `icon` square). Variants: `default` (solid Ember,
  hover fades to 80% alpha), `outline`, `secondary`, `ghost`, `link`, and a
  **soft-tinted `destructive`** (`bg-destructive/10 text-destructive`) — the
  destructive action is tinted, not a saturated red fill. Only one solid-primary
  button per view.
- **Inputs:** 36px tall, `rounded-md`, transparent (`dark:bg-input/30`),
  `shadow-xs`, hairline `border-input`. Focus shows `border-ring` +
  `ring-ring/50 ring-2`; invalid shows `ring-destructive/20 ring-[3px]`. Support
  `startAdornment`/`endAdornment` via an input-group wrapper with divider
  borders.
- **Cards:** `bg-card`, `rounded-xl`, 24px padding, `shadow-md` → `shadow-lg` on
  hover. Sub-parts: `CardHeader` (grid, container-query aware), `CardTitle`
  (16px medium), `CardDescription` (muted 14px), `CardAction`, `CardContent`,
  `CardFooter`. A `size="sm"` prop compacts padding and title.
- **Dialogs:** centered, `rounded-xl`, `p-6`, `ring-1 ring-border shadow-2xl`,
  `zoom-in-95`/fade animation, `bg-black/60` overlay. Close is a `ghost`
  `icon-sm` button (lucide `XIcon`) top-right with an `sr-only` label.
- **Tables:** `text-sm`, `overflow-x-auto`. Header `bg-muted/30`; `TableHead` is
  `text-xs font-medium uppercase tracking-wider text-muted-foreground`, 44px
  tall. Rows hover `bg-muted/50`, selected `bg-muted`; cells 48px, `px-3 py-2`.
- **Badges:** pills (`rounded-4xl`, 16px tall, `text-xs font-medium`). Rich
  semantic set: tinted (`bg-<color>/15 text-<color>`, hover `/25`) and `-filled`
  variants for `info`, `success`, `warning`, `destructive`, plus `secondary`,
  `outline` (default), `ghost`, `link`. Prefer the **tinted** form for status;
  reserve `-filled` for emphasis. The quiet pre-state group (`secondary`:
  draft, awaiting payment, unverified, void) keeps a hairline `border-border`
  and `text-muted-foreground` so it reads as an intentional, muted pill rather
  than unstyled text.
- **Lifecycle status:** always render it through **`StatusBadge`**
  (`src/components/shared/status-badge.tsx`) — never a bespoke pill. It owns
  the status→variant mapping, the leading dot, and the status-flip transition
  when the status changes on a mounted badge. It replaces a raw `Badge` with
  an inline status color and a dot-plus-text row assembled by hand. Use it
  instead of a hand-rolled tinted `<span>` pill too, even where the scanner
  in the Enforcement section doesn't catch that shape.

**Recurring patterns:** focus rings are always `ring-ring/50` at `ring-[3px]`
(buttons/badges) or `ring-2` (inputs); invalid state is
`aria-invalid:ring-destructive/20 dark:.../40`; color is modulated with opacity
suffixes (`/10 /15 /20 /30 /50 /80`) instead of new tokens; transitions run
100–150ms on `color`/`box-shadow`.

## Table Cells & Display Primitives

Every table and detail panel composes from a small set of shared leaf
components in `src/components/shared/` rather than hand-rolling formatting
per column.

- **Money cells (`MoneyCell`):** right-aligned, `font-mono tabular-nums`,
  formatted through `formatCurrency`. A currency symbol already disambiguates
  most mixes (EUR's `€` vs. USD's `$`), so the cell only adds a small muted
  currency code suffix (e.g. `$1,234.00 CAD`) when two currencies in the
  column would otherwise render with the same symbol (USD and CAD both use
  `$`). Everything else, single-currency columns included, stays bare.
  Right-aligned numeric columns also right-align their
  `DataTableColumnHeader` (wrap it in `flex justify-end`) and declare an
  explicit `size` so the column sits flush against its neighbors instead of
  stretching under `table-fixed`.
- **Date cells (`DateCell`):** `text-muted-foreground`, formatted through
  `formatDate`. Locale is explicit when a server page already has it
  (`getLocale()`). Client-only column files (already `"use client"`) omit
  `locale`, and it resolves from the `locale` cookie via `useClientLocale`,
  deferred a tick past hydration so SSR and the first client paint match.
- **Placeholder (`Placeholder`):** the single glyph for "this value is
  absent," an **en dash** (`–`), never an em dash (banned everywhere in this
  codebase). Three tones cover every existing call site: `default` (bare),
  `muted` (`text-muted-foreground`), `faint` (`text-muted-foreground/60`).
  `MoneyCell` and `DateCell` fall back to it automatically; use it directly
  for any other absent scalar (missing creator, missing self-billed invoice,
  and so on).
- **Inline click counts (`ClicksCount`):** muted icon plus text, not a
  bordered chip, for the tracked-link click count (deliverables table and the
  deliverable detail page). A dotted underline and `Tooltip` appear only when
  bot-excluded clicks exist; otherwise it is plain text.
- **Empty states (`EmptyState`):** a thin page/panel wrapper around shadcn's
  `Empty` primitive (`Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`,
  `EmptyDescription`, `EmptyContent` in `src/components/ui/empty.tsx`), not a
  hand-rolled component. Two variants, chosen by context, not by taste.
  - `page`, a page or tab's sole content: `EmptyMedia variant="icon"` when an
    icon is given, `EmptyTitle`/`EmptyDescription` for message/description,
    `EmptyContent` for an action. Generous padding, centered.
  - `panel`, a compact solid-bordered box (`border border-solid`, `p-6`) for
    empty sections inside a larger layout: dashboard cards, table bodies.
    Still uses `EmptyMedia variant="icon"`, `EmptyTitle`, and an optional
    `EmptyDescription`, just sized down (smaller icon chip, `text-sm` title,
    `text-xs` description) so it reads as a designed empty state without
    ballooning row or card height. Every `panel` call site passes an `icon`:
    `DataTable` swaps between a search icon ("No results", filtered) and an
    inbox icon ("No data yet", unfiltered) based on `columnFilters`, and the
    dashboard cards use a context icon (bell for notifications, megaphone for
    campaigns). Replaces two anti-patterns that used to be hand-rolled per
    call site: the dead stretched `<div className="... rounded-lg border
    py-8 ...">` box, and the data table's bare `"No results."` text cell with
    no border, icon, or affordance at all.

## Editing & Actions

Two editing paradigms cover the admin app; there is no third option, and the
old "always-open editor with conditional Save/Cancel" pattern is retired.

- **Popover edit:** for one or two independent scalar fields (a title, a
  tracked link, a settlement amount) that don't warrant a full form. A pencil
  or click-to-edit trigger opens a `Popover` with its own inline Save/Cancel,
  scoped to just that field. Shared implementation lives in
  `InlineEditPopover` (`src/components/shared/inline-edit-popover.tsx`); Save
  only enables once the value has actually changed and isn't empty.
- **Batched form:** for anything with more than a couple of fields, or fields
  that are meaningfully related (a brief and its notes, a full brand or
  campaign record). The whole section is a form; changes accumulate locally
  and commit together through `useEditFormShell` + `FormShell`, which render
  the save-variant sticky footer described below. Nothing saves per-field.

**Sticky footer variants:** `StickyFooter` takes a required `variant` prop,
`"save"` and `"actions"`, and both render the identical flush chrome:
`border-t bg-background/85 backdrop-blur-sm`, no shadow, no rounding, never a
floating card. An earlier version gave `actions` a `rounded-t-xl border
bg-card shadow-md` treatment to read as "act on this record" rather than
"save this edit," but in practice a save bar and an actions bar sitting one
page apart with different chrome just read as inconsistent, so the
structural chrome is unified. `variant` stays on the prop as a label for
which paradigm a given footer belongs to, and content or subtle emphasis can
still diverge between them, but never the border/radius/shadow/background.

- **`save`** for the batched-form paradigm above. Shows dirty-state status
  (e.g. "Unsaved changes") plus Discard/Save. Used by `FormShell` and every
  create/edit form (brand, creator, campaign, campaign brief & notes).
- **`actions`** for whole-record state transitions on a detail page (issue
  an invoice, release a payout, void a record). Shows a status caption plus
  the record's available actions. Used by the invoice detail footer and
  `payout-release-footer.tsx`.

**Action hierarchy inside `actions`:** the primary button, when one exists,
leads the row, read first, not tucked behind secondary controls at the far
right. It's the single forward action for the record's current status (e.g.
"Finalize & send" on a draft invoice, "Release" on an eligible payout). When
a status has no forward action, show none; don't promote a rare or
destructive action to primary just to fill the space, and don't add filler
chrome to compensate for the row being short. Everything that isn't the
primary (a "view externally" link, a rare record-scoped action, every
destructive transition) follows as one tightly-spaced secondary cluster: a
muted `link`-variant button (e.g. "View on Stripe") plus a single `ghost`
icon-only overflow trigger (`MoreVertical`, `DropdownMenu`) holding
everything else. That's two visual groups, primary and secondary cluster,
not three or four unrelated widgets spread across the row. Rare actions
belong inside the menu, not beside it as their own button: editing a draft
happens far less often than finalizing it, so "Edit draft" lives in the
menu rather than as an outline button competing with the primary for
attention. A menu with exactly one item is fine and expected, that's the
alternative to promoting a rare or destructive action to a standalone
button, not a smell. When there's no primary (open, uncollectible, paid,
void invoices), the secondary cluster is the whole row, so the most
important element (the Stripe link) is already what's read first without a
separate case to handle. This mirrors how Stripe's own dashboard treats a
draft invoice (Finalize primary and first, Edit/Delete/duplicate behind a
"More" menu) and the general rule that overflow menus exist to hide rare
actions, not to hide color.

**Hide impossible actions, don't disable them:** inside an `actions` overflow
menu, an action that isn't available in the record's current status is
omitted entirely, not shown disabled. The footer's status caption already
explains the state (e.g. "Paid in full."), so a disabled menu item repeating
that reason is redundant. Worse, if every item in the menu is disabled, the
trigger becomes a button that provably does nothing, which is a bug, not a
feature. If a menu would end up empty, don't render the trigger at all (see
`invoiceActionAvailability` in `src/features/invoices/display.ts`: paid and
void invoices resolve to zero menu items, so the invoice footer for those
statuses is just the status caption plus the "View on Stripe" link, no menu).
Within a menu, regular items lead and destructive items trail, separated by
one `DropdownMenuSeparator` when both kinds are present (a draft's menu is
"Edit draft" then "Delete draft"); never interleave them.

**Disabled-with-reason survives in exactly one shape:** a standalone primary
action that is temporarily blocked but will become available once some
condition resolves (payout release before the brand invoice is paid). There,
the action stays visible and disabled with a `Tooltip` explaining why, wrapped
in a `<span>` inside `TooltipTrigger asChild` (disabled elements don't fire
the pointer events a tooltip trigger needs), see `payout-release-footer.tsx`.
This differs from the invoice case above in kind, not just surface: a payout
either becomes eligible or it doesn't (there's one gate, one action, worth
explaining while you wait), whereas an invoice's void/delete/edit/finalize
availability is a full lifecycle branch (five statuses, four actions, mostly
mutually exclusive) where explaining every impossible combination via
disabled reasons is noise the status caption already covers.

**A "view externally" link is always available, not conditional on status:**
the invoice footer's "View on Stripe" link resolves to `hostedInvoiceUrl`
when Stripe has set one (any finalized invoice), and falls back to the
Stripe dashboard invoice page (`stripeDashboardUrl` in `src/config/stripe.ts`,
built from the stored `stripeInvoiceId`) when it hasn't (drafts, since Stripe
only populates `hostedInvoiceUrl` on finalize). The link itself is not a
business action, so it renders as a muted `link`-variant button rather than
competing with real actions, and it's part of the secondary cluster
described above, not gated behind the overflow menu.

## Detail Header

Every detail page (invoice, payout, campaign, brand, creator, deliverable)
opens with the same `EntityHeader` (`src/components/shared/admin/shared/entity-header.tsx`),
never a page-specific header. No avatar: every organization and person on
these pages is identified by initials only, there is no uploaded logo or
photo anywhere in the product, so a monogram chip would be decoration, not
information. The slot set is title plus four optional pieces:

- **Title:** `name`, the `h1`. Truncates rather than wraps.
- **Status badge:** `status`, shown only for entities with a real
  lifecycle (invoice, payout, campaign, deliverable), renders the shared
  `StatusBadge`, which owns the status→color mapping and the flip
  transition. Carries `data-testid="detail-status"`, asserted by the e2e
  suite's `statusBadge()` helper, do not rename or drop it. Brand and
  creator pages pass no `status` and render no badge at all; they are a
  fixed kind, not a lifecycle, and the sidebar section and breadcrumb
  trail an admin used to get there already say "this is a creator" or
  "this is a brand", so a repeated BRAND/CREATOR pill in the header would
  answer a question navigation had already answered.
- **Subtitle row:** built from two typed props, never a free-form
  `ReactNode`, so a consumer cannot hand it more than the design allows.
  `fact?: ReactNode | ReactNode[]` is the fact (or ordered facts) that
  disambiguate this record from its siblings, never amounts, FX
  estimates, or payout method (those belong to the cards/panels below,
  not the header). The single-fact form stays the norm: the brand on a
  deliverable or payout, the campaign on an invoice. Campaign is the one
  page whose identity is a composite (brand, currency, reference ID,
  payment terms, activation and completion dates once set), so it passes
  the array form; each item renders in order, separated by `·`.
  `createdAt?: string` is the preformatted creation date (callers format
  with `formatDate` before passing it, keeping locale handling out of the
  header). When both are present the header renders `<fact(s)> · Created
  <date>`; when only `createdAt` is present (brand, creator) it renders
  `Created <date>` alone. Keep the array short enough to stay on one line
  at 1280px: trim or drop `createdAt` before letting it wrap.
- **`titleAction`:** sits directly after the title, before the badge.
  Optional. The one live example is the inline-rename pencil
  (`InlineEditPopover`) on campaign and deliverable, the two entities an
  admin renames/edits from the header itself; the other four pages pass
  nothing.
- **`actions`:** a single right-aligned slot for the record-scoped
  controls described under "Editing & Actions": buttons (e.g.
  deliverable's "Approve deliverable") or an overflow trigger (e.g.
  campaign's `MoreVertical` cancel/copy-link menu). Optional, empty on
  pages with no header-level actions (invoice, payout use the sticky
  footer instead).

## Do's and Don'ts

- **Do** reserve the Ember `primary` for the single most important action, focus
  state, or active nav item per view.
- **Don't** use `primary` as a large background fill or decorative element.
- **Do** convey status with **soft tints** (`bg-<status>/10–15` + `text-<status>`)
  for inline/subtle cases; reserve saturated `-filled` variants for emphasis.
- **Don't** hand-pick raw hex/oklch values in components — reference the semantic
  tokens (and their `/opacity` modifiers), so dark mode and theming keep working.
- **Do** keep controls at `rounded-md`, containers at `rounded-xl`, pills at
  `rounded-4xl`; **don't** mix radii within one element group.
- **Do** lean on tone and hairline alpha borders for hierarchy before adding
  shadow; keep shadows soft (`shadow-md` for cards, `shadow-2xl` only for modals).
- **Do** use Blinker for `h1`–`h3` and Inter for everything else; **don't**
  introduce oversized hero type — density and weight carry hierarchy here.
- **Do** maintain WCAG AA contrast (4.5:1 body text); the warm neutrals and
  status hues are tuned for it in both themes.
- **Don't** disable or restyle the standard focus ring — accessibility depends on
  the consistent `ring-ring/50` treatment.

## Motion

Motion is quiet and purposeful, tuned by shared tokens:

```
--duration-fast: 100ms;   --duration-normal: 150ms;
--duration-slow: 250ms;   --duration-slower: 320ms;
--ease-out:    cubic-bezier(0.16, 1, 0.3, 1);
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
```

- Use **100–150ms** for hovers, focus, and color/shadow transitions; reserve
  `slow`/`spring` for entrance emphasis (e.g. dialog `zoom-in-95`).
- Custom `breathe` and `shimmer` keyframes exist for subtle loading/attention
  states.
- **Always respect `prefers-reduced-motion`:** the global reset collapses every
  animation and transition to `0.01ms`. Never build interactions that depend on
  animation to convey meaning.

**JS-driven motion vocabulary:** anything animated with `motion/react` (rather
than a plain CSS transition) draws its durations, eases, and variants from
`src/lib/motion-tokens.ts`, applied through the primitives in
`src/components/shared/motion.tsx`. Never pass a raw duration or bezier to a
`motion.*` component; import the token or preset instead. Four primitives
cover every case so far:

- **Enter / exit** (`enterExitVariants` with
  `useMotionTransition("enter" | "exit" | "tabSwitch")`): content appearing or
  disappearing in place. Route transitions (`PageTransition`) use `enter`/
  `exit` — exit runs on `fast`, quicker than enter's `normal`, so things leave
  faster than they arrive. Tab panel switches (`AnimatedTabs`) use the
  `tabSwitch` preset instead, on `slower` (320ms): panels stay mounted and
  only cross-fade in place, so the reveal needs to read as a calm, deliberate
  hand-off rather than a snap.
- **Status flip** (`StatusFlip`): a value flipping between discrete states on
  the same element, e.g. `StatusBadge` crossfading its dot and label when the
  `status` prop changes. Quick and understated (`fast` + `ease-in-out`) — it's
  a correction, not a celebration.
- **Save confirm** (`SaveConfirm`): a brief spring pulse right after a save or
  submit succeeds, to confirm the state landed. Trigger it once per successful
  mutation, not on every render of the saved value.
- Every primitive resolves its transition through `useMotionTransition`, which
  reads `useReducedMotion()` and collapses to a zero-duration transition when
  the user prefers reduced motion — no per-call-site opt-in needed.

**When not to animate:** motion only communicates a state change worth
tracking. Skip it for static layout, decorative flourishes, or anything that
would replay on every render rather than on an actual before/after. If a
component doesn't have a real "before" and "after," it doesn't need a
primitive.

## Iconography

Icons come from **lucide-react** (`iconLibrary: "lucide"`), line-based to match
the system's hairline borders and restrained tone. Let container components size
them (buttons `size-4`, badges/small controls `size-3`) rather than setting sizes
ad hoc, and pair interactive icons with accessible labels (`sr-only` text) as the
dialog close button does.

## Enforcement

Biome has no custom-rule capability, so the canon is enforced by a structural
Vitest test, `src/lib/component-canon.test.ts`, against the rules and
protect-list in `src/lib/component-canon.ts`. That file's `CANON_RULES` array
is the authoritative, up-to-date list of anti-patterns it scans for; read it
rather than trusting a description here to stay in sync. The scan fails on
any offender that isn't on the explicit `CANON_EXCEPTIONS` list in the same
file. That list is page-sweep debt; it shrinks as pages migrate and never
grows for new code. Sweeping a page runs the checklist in
`src/lib/component-canon-checklist.md` and clears the page's entry from the
exception list.
