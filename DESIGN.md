---
version: alpha
name: Eggflame
description: >-
  Design system for the Eggflame admin platform. A calm, professional,
  data-dense productivity UI built on shadcn/ui (radix-vega) and Tailwind v4,
  with a warm orange-red brand accent, a Blinker / Inter / Geist Mono type
  stack, neutral surfaces, small radii, and flat cards. The
  admin, brand and creator apps share these tokens. Light theme is canonical;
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
  primary: "oklch(0.585 0.2 36.18)"
  primary-hover: "oklch(0.54 0.2 36.18)"
  primary-text: "oklch(0.54 0.2 36.18)"
  primary-foreground: "oklch(1 0 0)"
  # Neutrals
  secondary: "oklch(0.965 0.002 90)"
  secondary-foreground: "oklch(0.207 0.004 48.53)"
  muted: "oklch(0.965 0.002 90)"
  muted-foreground: "oklch(0.45 0.02 260)"
  accent: "oklch(0.15 0.005 48 / 0.07)"
  accent-foreground: "oklch(0.207 0.004 48.53)"
  # Status roles. Each has four tokens: solid, tint, border, text.
  destructive: "oklch(0.51 0.2 10)"
  destructive-foreground: "oklch(1 0 0)"
  destructive-tint: "oklch(0.6 0.2 10 / 0.16)"
  destructive-border: "oklch(0.51 0.2 10 / 0.6)"
  destructive-text: "oklch(0.51 0.2 10)"
  warning: "oklch(0.5 0.13 62)"
  warning-foreground: "oklch(1 0 0)"
  warning-tint: "oklch(0.75 0.15 70 / 0.26)"
  warning-border: "oklch(0.5 0.13 62 / 0.7)"
  warning-text: "oklch(0.5 0.13 62)"
  success: "oklch(0.42 0.12 160)"
  success-foreground: "oklch(1 0 0)"
  success-tint: "oklch(0.62 0.14 162 / 0.22)"
  success-border: "oklch(0.42 0.12 160 / 0.65)"
  success-text: "oklch(0.42 0.12 160)"
  info: "oklch(0.47 0.13 255)"
  info-tint: "oklch(0.6 0.13 255 / 0.16)"
  info-border: "oklch(0.47 0.13 255 / 0.7)"
  info-text: "oklch(0.47 0.13 255)"
  neutral: "oklch(0.45 0.005 60)"
  neutral-tint: "oklch(0.15 0.005 48 / 0.07)"
  neutral-border: "oklch(0.15 0.005 48 / 0.47)"
  neutral-text: "oklch(0.45 0.02 260)"
  # Lines & focus (alpha-tinted)
  border: "oklch(0.15 0.005 48 / 0.1)"
  input: "oklch(0.15 0.005 48 / 0.47)"
  ring: "oklch(0.62 0.2 36.18)"
  # Data visualisation
  chart-1: "oklch(0.62 0.2 36.18)"
  chart-2: "oklch(0.556 0.055 245.31)"
  chart-3: "oklch(0.907 0.145 94.75)"
  chart-4: "oklch(0.861 0 89.88)"
  chart-5: "oklch(0.207 0.004 48.53)"
  chart-series-1: "oklch(0.7 0.16 240)"
  chart-series-2: "oklch(0.82 0.16 90)"
  chart-series-3: "oklch(0.5 0.16 270)"
  chart-series-4: "oklch(0.82 0.13 315)"
  chart-series-5: "oklch(0.58 0.1 210)"
  chart-series-6: "oklch(0.74 0.13 15)"
  chart-series-7: "oklch(0.5 0.1 135)"
  chart-series-8: "oklch(0.62 0.13 75)"
  # Sidebar / navigation shell
  sidebar: "oklch(0.99 0.001 90)"
  sidebar-foreground: "oklch(0.207 0.004 48.53)"
  sidebar-primary: "oklch(0.585 0.2 36.18)"
  sidebar-primary-foreground: "oklch(1 0 0)"
  sidebar-accent: "oklch(0.15 0.005 48 / 0.07)"
  sidebar-accent-foreground: "oklch(0.207 0.004 48.53)"
  sidebar-border: "oklch(0.15 0.005 48 / 0.1)"
  sidebar-ring: "oklch(0.62 0.2 36.18)"
  nav-on: "oklch(0.15 0.005 48 / 0.07)"
  nav-on-foreground: "oklch(0.207 0.004 48.53)"
typography:
  page-title:
    fontFamily: Blinker
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: Blinker
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.33
  stat:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.33
  title:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.43
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.43
  body-muted:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.38
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.38
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.33
  micro:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: 500
    lineHeight: 1.45
  caps:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: 0.08em
  mono:
    fontFamily: Geist Mono
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.5
rounded:
  none: 0px
  sm: 4px
  md: 8px
  lg: 12px
  xl: 12px
  2xl: 14px
  3xl: 16px
  4xl: 22px
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  control-height: 32px
  control-height-touch: 36px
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
    height: 32px
    padding: 0 12px
  button-default-hover:
    backgroundColor: "{colors.primary-hover}"
  button-outline:
    backgroundColor: transparent
    borderColor: "{colors.input}"
    textColor: "{colors.foreground}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 32px
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    rounded: "{rounded.md}"
    height: 32px
  button-ghost:
    backgroundColor: transparent
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: 32px
  button-destructive:
    backgroundColor: "{colors.destructive-tint}"
    textColor: "{colors.destructive}"
    rounded: "{rounded.md}"
    height: 32px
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
    rounded: "{rounded.2xl}"
    padding: 24px
  badge:
    backgroundColor: transparent
    textColor: "{colors.foreground}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    height: 22px
    padding: 0 9px
  table-head:
    backgroundColor: "oklch(0.965 0.002 90 / 0.3)"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.caps}"
    height: 44px
  table-cell:
    textColor: "{colors.foreground}"
    typography: "{typography.body-md}"
    height: 48px
    padding: 8px 12px
---

# Eggflame Design System

## Overview

Eggflame is a **productivity platform** for managing brand ↔ creator
campaigns, invoices, and payouts. The admin, brand and creator apps share one
token set, taken from the kitchen sink board. The interface personality is **calm, precise,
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

The palette is a neutral foundation with one accent and four status tones.
Neutrals stay neutral. Colour is for the one primary action and for
exceptions. Roles map directly to shadcn/ui token names.

- **Primary, Ember (`oklch(0.585 0.2 36.18)`):** A warm orange-red, the sole
  brand accent. Reserved for the single most important action per screen. Hover
  is `--primary-hover` (`oklch(0.54 0.2 36.18)`). The kitchen sink value is
  `0.62`; the fill is darker so white text reaches WCAG AA (4.6:1). Focus rings
  and the first data series keep `0.62`. Orange text, such as links, uses
  `text-primary-text` (`0.54` light, `0.7` dark) so it passes AA on every
  surface; never `text-primary`. Never use it as a large fill, for
  decoration, or for active navigation.
- **Foreground — Ink (`oklch(0.207 0.004 48.53)`):** Near-black warm charcoal
  for body text and headings; the same value backs `secondary`/`accent`
  foregrounds.
- **Background — Warm Paper (`oklch(0.975 0.002 90)`):** A soft off-white page
  field, warmer than pure white. **Card / Popover** sit *above* it at near-white
  (`0.995`–`1.0`) so containers read as gently raised.
- **Surface (`oklch(0.965 0.002 90)`):** A subtle recessed neutral shared by
  `secondary` and `muted`, used for inset panels and quiet chrome.
- **Accent (`oklch(0.15 0.005 48 / 0.07)`):** The soft neutral tint for hover
  fills, picked rows and the active sidebar item
  (`--nav-on`). In dark mode it is alpha-tinted white.
- **Muted Foreground (`oklch(0.45 0.02 260)`):** A cool slate for captions,
  metadata, table headers, and placeholder text.
- **Status colours:** a status badge follows three rules, in this order of
  volume. **The icon is the stage:** a dashed circle is not started, a half
  circle is running, a check is done, a slashed circle is stopped on purpose.
  **Red is a problem:** `destructive` on its tint, with a clock for late and a
  triangle for failed. **A solid pill waits on the reader:** `foreground` fill,
  or solid `destructive` when it is also late. Running and done carry no fill,
  only a blue (`info`) or green (`success`) icon, because colour only stands
  out when most rows have none. Amber (`warning`) is not a status colour:
  people read it as "caution, about to change", not as "late". It stays for
  warnings outside badges.
- **Status tokens:** each role (`success`, `warning`, `destructive`, `info`,
  `neutral`) has a solid, a `-tint`, a `-border` and a `-text` token in both
  themes. Never put an opacity suffix on a status colour. `destructive` sits
  26° of hue away from Ember, so an overdue mark never reads as the primary
  button. Each `-border` reaches 3:1 on page, card and popover in both
  themes. `src/lib/ui-system.test.ts` checks all four rules.
- **Border / Input (`oklch(... / 0.1)` and `/ 0.47`):** Lines are alpha-tinted
  ink, never solid gray, so they stay quiet on any surface. In dark mode they
  become alpha-tinted white (`border` is `/ 0.11`, `input` is `/ 0.38`). A dark
  divider keeps at least 1.25:1 on every surface. `input` reaches 3:1 against
  the page in both themes, so fills built from it use low alphas (`bg-input/11`).
- **Charts:** `chart-1` is the brand Ember; `chart-2`–`chart-5` add a muted blue,
  warm yellow, light gray, and ink for categorical series. A series whose fill
  is under 3:1 against the card (the balance chart's Pending) gets a
  `muted-foreground` outline on its bar and legend mark. A chart with one
  series per deliverable takes `chart-series-1` to `chart-series-8`. They step
  in lightness as well as hue, so they stay apart under deuteranopia. The dark
  theme has its own eight, each at 3:1 or more on every dark surface. The
  light eight do not all reach 3:1 on the card.

Dark theme keeps identical hue roles at inverted lightness: background
`oklch(0.115 0.003 60)`, sidebar `0.135`, cards `0.17`, popovers `0.205`,
foreground `oklch(0.89 0.003 90)`, muted text `oklch(0.64 0.005 90)`. Primary is
unchanged so the brand accent stays constant across themes. The page is
darker than before so the card step grows (1.05 to 1.07), and muted text keeps
4.5:1 on a hovered row in a popover. Cards still need their border.

## Typography

Three families, each with a clear job. All three load through `next/font` in
`src/app/layout.tsx`.

- **Blinker (`--font-heading`):** The heading voice, only at 18px and up.
  It comes only from two utilities: `page-title` (24px) and `heading` (18px).
  Weight 600 is the only Blinker weight we load.
- **Inter (`--font-sans`):** All UI and body text, with the `cv11` and `ss01`
  font features. Body copy runs at
  14px on a 20px line with `font-variant-numeric: tabular-nums`. Section
  titles are 14px weight 600. Emphasis is weight 600.
- **Geist Mono (`--font-mono`):** Money in tables and rows, IDs and codes.
  Money always shows the currency sign and two decimals.

The scale has named steps only. `src/lib/ui-system.test.ts` refuses any other
font size, any heading font outside the two utilities and any letter-spacing
outside `caps`.

| Style | Class | Size |
| --- | --- | --- |
| Page title | `page-title`, through `PageTitle` (the only `h1`) | 24px, 600, Blinker |
| Heading | `heading` | 18px, 600, Blinker |
| Key figure | `stat` | 24px, 600, Inter, tabular |
| Large body | `text-lg`, `text-base` | 18px, 16px |
| Body and section title | `text-sm` | 14px |
| Muted line | `text-small` | 13px |
| Label and badge | `text-xs` | 12px |
| Micro | `text-micro` | 11px |
| Capital label | `caps` | 11px, 600, 0.08em, uppercase |

List, detail, create, auth and error pages all open with the same
`PageTitle`. A key figure has one size and one family on every page.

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
  padding. A row grows to about 56px when its identity cell has a second line.
- **Controls:** buttons and inputs are **32px** (`h-(--control-height)`),
  small buttons 28px. On a coarse pointer they grow to 36px and 32px
  (`--control-height` and `--control-height-sm`). Inputs pad `4px 10px`.
- **Sidebar:** 240px wide.

Group related items into a single card with generous internal padding; separate
unrelated groups with whitespace rather than heavy dividers.

## Elevation & Depth

Depth is **tonal first**. Cards are flat: they separate from the page by a
lighter tone and an alpha-tinted border, with no shadow. One shadow is kept for
things that float: menus, popovers, hover cards, sheets and dialogs.

```
--shadow-xs: 0 1px 2px oklch(0 0 0 / 0.04);
--shadow-sm: 0 1px 3px oklch(0 0 0 / 0.06), 0 1px 2px oklch(0 0 0 / 0.04);
--shadow-md: 0 6px 16px oklch(0 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.05);
--shadow-lg: 0 16px 40px oklch(0 0 0 / 0.12), 0 4px 8px oklch(0 0 0 / 0.06);
```

Elevation ladder:

- **Inputs:** `shadow-xs` (a hairline lift).
- **Cards:** no shadow.
- **Menus and popovers:** `shadow-md`.
- **Sheets, selects and the floating action bar:** `shadow-lg`.
- **Dialogs / modals:** `shadow-2xl` plus a `bg-black/60` overlay with an
  optional `backdrop-blur-sm`.

In dark mode the steps are darker, since low-alpha black reads weakly on dark
surfaces. `shadow-md` is `0 8px 20px oklch(0 0 0 / 0.45)` and `shadow-lg` is
`0 20px 48px oklch(0 0 0 / 0.6), 0 4px 10px oklch(0 0 0 / 0.35)`.

## Shapes

Small radii on small parts, one card radius. The base radius is
`--radius: 0.5rem` (8px), with a computed scale:

- `sm` 4px, `md` 8px (base), `lg` 12px, `xl` 12px, `2xl` 14px, `3xl` 16px,
  `4xl` 22px, `full` 9999px.

Conventions:

- **Bar segments, checkboxes:** `rounded-sm` (4px).
- **Controls (buttons, inputs, selects, nav items, menu items):** `rounded-md`
  (8px).
- **Cards, panels, menus and popovers:** `rounded-xl` (12px). `rounded-lg`
  resolves to the same 12px, so older bordered panels match cards.
- **Dialogs:** `rounded-2xl` (14px).
- **Pills and avatars:** `rounded-full`. People are round; brands and
  currencies are square.

Don't mix radii arbitrarily within one composition.

## Components

All components are shadcn/ui (`radix-vega` style, `neutral` base), built with the
`cn()` helper, `data-slot` attributes, and CVA variant maps kept in dedicated
`*-variants.ts` files. Icons are **Phosphor**, imported from `@/components/icons` and auto-sized by their container
(`size-4` in buttons, `size-3` in badges).

- **Buttons:** `rounded-md` (8px), 13px weight 600, `0 12px` padding, default
  height 32px (`xs` 24 / `sm` 28 / `lg` 40 / `icon` square). On a coarse
  pointer the default is 36px and `sm` is 32px. Variants: `default` (solid
  Ember, hover `bg-primary-hover`), `outline` (transparent, `border-input`,
  neutral), `secondary`, `ghost`, `link`, and a **soft-tinted `destructive`**
  (`bg-destructive-tint text-destructive`). Only one solid-primary button per
  view. Row verbs are small, outlined and never coloured.
- **Inputs:** 36px tall, `rounded-md`, transparent (`dark:bg-input/11`),
  `shadow-xs`, hairline `border-input`. Focus shows `border-ring` +
  `ring-ring/50 ring-2`; invalid shows `ring-destructive-tint ring-[3px]`. Support
  `startAdornment`/`endAdornment` via an input-group wrapper with divider
  borders.
- **Cards:** `bg-card`, `rounded-xl` (12px), 24px padding, a hairline border
  and no shadow. Sub-parts: `CardHeader` (grid, container-query aware), `CardTitle`
  (16px medium), `CardDescription` (muted 14px), `CardAction`, `CardContent`,
  `CardFooter`. A `size="sm"` prop compacts padding and title.
- **Dialogs:** centered, `rounded-2xl` (14px), `p-6`, `ring-1 ring-border shadow-2xl`,
  `zoom-in-95`/fade animation, `bg-black/60` overlay. Close is a `ghost`
  `icon-sm` button (`CloseIcon`) top-right with an `sr-only` label.
- **Tables:** `text-sm`, `overflow-x-auto`. Header `bg-muted/30`; `TableHead` is
  `caps text-muted-foreground`, 44px
  tall. Rows hover `bg-muted/50`, selected `bg-muted`; cells 48px, `px-3 py-2`.
- **Badges:** pills (`rounded-full`, 22px tall, `0 9px` padding, 12px weight
  600). The eight status variants (`not-started`, `running`, `done`,
  `stopped`, `late`, `failed`, `yours`, `yours-late`) belong to `StatusBadge`
  alone. Non-status pills use `secondary` or `outline` (default); `filled`, `ghost`,
  `link` and `destructive` remain for rare cases.
- **Lifecycle status:** always render it through **`StatusBadge`**
  (`src/components/shared/status-badge.tsx`), never a bespoke pill, and pass
  the `kind` of object the status belongs to. One word means different things
  per object ("pending" is a payout to release, unapproved work, or an
  unconfirmed email), so `src/components/shared/status-registry.ts` holds the
  label, the look and a one-line meaning for every status of every kind. The
  meaning is the pill's `title`. The look depends on the reader: an overdue
  invoice is red text on a red tint for the brand that must pay it. Every pill has an icon
  and a word, so colour is never the only cue. A draft (dashed, empty) never
  looks like a cancelled or void thing (filled grey, slashed). A status
  without a `kind`, such as the "Overdue" flag beside a date, falls back to
  the generic mapping in `status-badge-variants.ts`. `StatusBadge` also owns
  sentence-case labels and the status-flip transition.
- **Sidebar navigation:** the active item has the neutral `--nav-on` tint,
  `--nav-on-foreground` text and weight 600. No orange and no side bar. The
  account avatar in the footer is neutral and round: `bg-secondary`, an inset
  1px `--input` ring, and initials from the first and last name. Its menu
  opens above the trigger and holds the account pages, a Theme submenu and
  Log out. Settings live there, not in the nav list. Search and the
  notification bell share one row at the top; the bell is icon-only with a
  count badge.

**Recurring patterns:** focus rings are always `ring-ring/50` at `ring-[3px]`
(buttons/badges) or `ring-2` (inputs); invalid state is
`aria-invalid:ring-destructive-tint`; status colours use their `-tint` and
`-border` tokens, and neutral colour is modulated with opacity suffixes
(`/10 /15 /20 /30 /50 /80`); transitions run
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
- **Identity cells (`IdentityCell`):** the first data column of a table. The
  row's name in medium weight, and the parent or qualifier (the brand of a
  campaign, the campaign of a payout, an invoice number, an email) as a muted
  12px second line in the same cell, never in its own column. It truncates
  with a `title`; `overflow="wrap"` is for phone lists, where no hover exists.
- **Text cells (`TextCell`):** any other user text in a column. Truncates with
  a `title`. A bare `{row.original.name}` in a cell is a canon violation,
  because under `table-fixed` it paints over the next column.
- **State cells (`StateCell`):** a `StatusBadge` plus an optional muted detail
  that belongs to that status (the release date of a released payout, the paid
  date of paid work). The detail does not get its own column.
- **Column order:** select, identity, state, facts, one date, money, action.
  Money is the last data column and is never truncated. A column header names
  the entity ("Campaign", "Creator"), not "Name".
- **Column widths:** the identity column is the flexible one: it sets a
  `minSize` and no `size`. Status, date, money and action columns set a
  `size`. `DataTable` sums these into a table minimum width, so a narrow
  container scrolls the table instead of crushing the flexible column to zero.
- **Icons in cells:** an icon appears in a cell only when it is the value
  (a platform logo, a flag), a warning, an external-link mark, or the
  Next up status tile, whose fill tells blocked, your action and waiting
  apart. Any other icon never labels text.
- **Placeholder (`Placeholder`):** the single glyph for "this value is
  absent," an **en dash** (`–`), never an em dash (banned everywhere in this
  codebase). Two tones cover every existing call site: `default` (bare) and
  `muted` (`text-muted-foreground`). Never fade muted text below it.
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
    dashboard cards use a context icon (bell for notifications, campaigns icon for
    campaigns). A `DataTable` with zero rows shows the panel without its
    border and without the table header. Replaces two anti-patterns that used to be hand-rolled per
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
- **Date field:** every date field is the shared `DatePicker`
  (`src/components/shared/date-picker.tsx`), never a native date input. It is
  a 32px text input in an `InputGroup` that shows the date through
  `formatDate` and reads a typed date on blur or Enter. Text that is not a
  date stays in the field and the form rejects it. A calendar button at
  the end of the input opens the calendar, after a clear button when the field
  is optional. The calendar spends
  colour on two things only: the chosen day is filled with `primary`, and
  today is set in `primary-text`.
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
icon-only overflow trigger (`MoreIcon`, `DropdownMenu`) holding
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
the action stays visible and disabled, with the reasons listed beside it in
14px foreground text, each behind a `warning` triangle, see
`payout-release-footer.tsx`. A save footer marks its status the same way when
the status is what blocks the submit button.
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

## Links

- **`TextLink`** (`src/components/shared/text-link.tsx`) is the link inside
  text. It carries a quiet underline at rest and a full one on hover. An `<a>`
  that cannot be a `TextLink` takes the same `text-link` class. No link shows
  its underline only on hover.
- **`RowLink`** (`src/components/shared/row-link.tsx`) is the action link at
  the end of a row or heading ("View post", "All campaigns"). It is muted,
  weight 500 and ends with an icon. Link text is never heavier than 500.

## Detail Header

Every detail page (invoice, payout, campaign, brand, creator, deliverable)
opens with the same `EntityHeader` (`src/components/shared/entity-header.tsx`),
never a page-specific header. No avatar: every organization and person on
these pages is identified by initials only, there is no uploaded logo or
photo anywhere in the product, so a monogram chip would be decoration, not
information. The slot set is title plus four optional pieces:

- **Title:** `name`, the `h1`. Truncates rather than wraps, and shows the full
  name on hover.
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
  `fact?: ReactNode` is the one fact that disambiguates this record from
  its siblings (the brand on a campaign, the creator on a deliverable or
  payout, the brand on an invoice), never a second fact, never amounts,
  FX estimates, or payout method (those belong to the cards/panels below,
  not the header). `createdAt?: string` is the preformatted creation date
  (callers format with `formatDate` before passing it, keeping locale
  handling out of the header). When both are present the header renders
  `<fact> · Created <date>`; when only `createdAt` is present (brand,
  creator) it renders `Created <date>` alone.
- **`titleAction`:** sits directly after the title, before the badge.
  Optional. The one live example is the inline-rename pencil
  (`InlineEditPopover`) on campaign and deliverable, the two entities an
  admin renames/edits from the header itself; the other four pages pass
  nothing.
- **`actions`:** a single slot, right of the title or below it when the title
  would get too narrow, for the record-scoped
  controls described under "Editing & Actions": buttons (e.g.
  deliverable's "Approve deliverable"), an overflow trigger alone (e.g.
  campaign's `MoreIcon` cancel/copy-link menu), or a button plus
  overflow (invoice's outline "View on Stripe" button, its most-used
  action kept one click away, followed by a `MoreIcon` menu holding
  Download PDF and Void invoice when either applies). Optional, empty on
  pages with no header-level actions (payout uses the sticky footer
  instead).

## Do's and Don'ts

- **Do** reserve the Ember `primary` for the single most important action and
  the focus state. The active nav item is neutral.
- **Don't** use `primary` as a large background fill or decorative element.
- **Do** convey status with `StatusBadge` and its three rules: icon for the
  stage, red for a problem, solid for what waits on the reader. **Don't** add a
  status colour, fill a running or done pill, or use amber for late.
- **Don't** hand-pick raw hex/oklch values in components — reference the semantic
  tokens (and their `/opacity` modifiers), so dark mode and theming keep working.
- **Do** keep controls at `rounded-md`, containers at `rounded-xl`, dialogs at
  `rounded-2xl`, pills at `rounded-full`; **don't** mix radii within one element
  group.
- **Do** lean on tone and hairline alpha borders for hierarchy before adding
  shadow; cards have no shadow (`shadow-md` for menus, `shadow-2xl` only for
  modals).
- **Do** use Blinker only through `page-title` and `heading`, Inter for
  text and Geist Mono for money in rows; **don't** introduce oversized hero type.
  Density and weight carry hierarchy here.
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

Icons come from **Phosphor** through the map in `@/components/icons`, in the
`regular` weight, with `fill` for the active nav item. Let container components size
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

Three more tests hold the tokens, words and loading screens:
`src/lib/ui-tokens.test.ts`, `src/lib/glossary.test.ts` and
`src/lib/loading-screens.test.ts`. Their debt is in
`src/lib/ui-allowlist.json` (#888, #769).
