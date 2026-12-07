# Frontend

Decisions and conventions for building admin UI. Design tokens (colors, spacing, radii) live in `DESIGN.md` and `src/app/globals.css` - not repeated here.

## Design direction

- Aesthetic: clean and professional, Linear dashboard as north star.
- Theme: light + dark mode with a toggle.
- Principle: clarity above all, every screen immediately understandable, no cognitive load.
- Layout: left sidebar with search, notifications and the account menu. No desktop top bar; phones keep a slim header with the menu button. The breadcrumb sits at the top of the page.
- Detail/edit forms are full-page navigations, never modals or slide-overs.
- Data tables are the primary list surface (sortable, filterable, dense).
- Finance views stay at summary level (campaign totals, budget/spent/remaining, payout status per creator), not transaction logs.
- Empty states are illustrated, with helpful copy and CTAs.

Propose deviations explicitly rather than drifting from these defaults.

## Page composition

- Files under `src/app/` do data fetching and computation only. Presentational JSX and pure helpers live in feature components (`features/<feature>/components/`) or pure modules (`features/<feature>/display.ts`), composed by the page.
- Shared detail primitives live in `src/components/shared/admin/shared/`:
  - `EntityHeader` (`entity-header.tsx`): the one header for every detail page. No avatar; nothing in the product has a real uploaded image, only derived initials, so a monogram chip added visual weight without adding information. One optional `status` slot renders the shared `StatusBadge` for lifecycle entities (invoice, payout, campaign, deliverable); brand and creator pass no status and render no badge, since the sidebar and breadcrumbs already identify them as a brand or creator. The subtitle is a typed `fact?: ReactNode` plus `createdAt?: string` (preformatted), never a free-form subtitle node, so it's structurally impossible to pass more than one fact plus the creation date; amounts, FX estimates, and payout method live in the page's cards, not the header. Optional `titleAction` (e.g. an `InlineEditPopover` rename pencil) and a single `actions` slot (buttons or an overflow trigger). Used on all six detail pages: invoice, payout, campaign, brand, creator, deliverable. See `DESIGN.md`'s "Detail Header" section for the full slot contract.
  - `DetailRow` (`detail-row.tsx`): the `<dl>` grid row (label left, value right) inside detail section cards.

## Micro-typography scale (dense settlement/lifecycle UI)

Exactly three tiers, to stop drift between `text-[9px]`/`text-[10px]`/`text-[11px]`/`text-xs`:

- Section eyebrow: always the shared `SectionLabel` component. Every section heading (Brief, Money in, Deliverables, Money out, Settlement progress) uses it; never hand-roll an uppercase label.
- Micro chip/marker: `text-[10px]`, the only place this size is allowed (timeline step markers, "Action needed" chip).
- Meta/data text: `text-xs` for all secondary lines (sublines, amount detail, hints). Avatar initials keep `text-[11px]` purely to fit the circle, a sizing exception, not a text tier.

Why: one predictable ladder keeps dense views legible. How to apply: reach for `SectionLabel` + `text-xs` first; propose a new tier explicitly rather than adding a stray pixel size.

## Charts

- Charts use shadcn's `ChartContainer` (`src/components/ui/chart.tsx`, a thin wrapper over Recharts) with a `ChartConfig` that maps each series to a label and a theme token (`var(--chart-2)`, `var(--success)`, ...), never a literal color. Tooltip and legend come from `ChartTooltipContent`/`ChartLegendContent` so every chart reads the same.
- The home page balance chart (`src/components/shared/admin/dashboard/balance-chart.tsx`) is the reference: one stacked column per currency (reserved for payouts, short, available, pending) on a single unitless y-axis, with the formatted total on each column cap and per-segment amounts in the tooltip. Mixed currencies share one axis on purpose, since the chart compares magnitude at a glance and the labels carry the currency; a bar per currency with its own axis would read as one figure being plotted twice.
- The `short` segment (`var(--warning)`) is the portion of the reserved-for-payouts amount the available balance can't currently cover: `ready` holds only the covered portion (`readyCents - shortfallCents`) so `ready + short` always equals the full reserved amount and the stack never double counts. Since it's money the platform does not have, it's drawn as a hatched, dashed ghost segment (a `<pattern>` in a `<defs>` child of `BarChart`, id'd per chart instance with `useId()`) stacked above all the real segments (`ready`, `free`, `pending`) instead of a solid block on top of the column, so the solid part of the column reads as the real balance; `totalCents`/`totalLabel` are the real balance only (`availableCents + pendingCents`), never the reserved amount. When a row is short, the cap label switches from `totalLabel` to `shortfallLabel` (`"<amount> short"`) rendered in warning color via a `LabelList` `content` render on the (now topmost) `short` Bar. It only appears in the legend when at least one row has a nonzero short amount (`legendType={hasShort ? "square" : "none"}`); its legend/tooltip swatch is a small dashed square with a diagonal line (`chartConfig.short.icon`) echoing the hatch instead of a solid swatch. Its tooltip row adds a muted second line explaining the shortfall.
- Segment hover fade is CSS-only (a `data-segment` marker plus an arbitrary `:has()` variant on `ChartContainer`), not React state. Recharts restarts a `Bar`'s animation on every re-render, which used to hide the `LabelList` mid-hover. `isAnimationActive={false}` on each `Bar` keeps cap labels visible at all times.
- Stacked segments are drawn with a custom `shape` so the 2px gap between segments and the 4px rounded cap land on the topmost nonzero segment, not blindly on the last series (Recharts' per-`Bar` `radius` rounds a zero-height segment when the top series is empty).
- The Balance section header links out to the Stripe balance page ("View in Stripe", `stripeDashboardUrl("/balance/overview")`) instead of a per-currency convert-to-EUR note under the chart; anything that isn't the chart itself now lives in that header action, not in markup below `ChartContainer`. The one exception is the folded-payout note (unheld-currency payouts folded into a bar, `BalanceRow.settlingNotes`): it renders directly below `ChartContainer`, so the plot keeps a fixed height for any number of notes, and it shares the legend's inset (`pl-10`, the y-axis width) so both center on the bars, not on the card.

## Data tables

One canonical `<DataTable>` component (`src/components/data-table/data-table.tsx`) on top of TanStack Table v9. Every table uses the one feature set in `src/lib/table-features.ts`, so a new table capability is added there first. Pagination and global search are URL-synced via nuqs in both table hooks. Detail-page sub-tables use `useDataTable` (`src/hooks/use-data-table.ts`), where sorting, column filters and column visibility also live in the URL with no persistence. The five top-level admin tables and the notifications table use `usePersistedDataTable` (`src/hooks/use-persisted-data-table.ts`) instead, which persists sorting, column filters and column visibility to localStorage under a per-table key (`src/lib/table-persistence.ts`), applied after mount to avoid a hydration mismatch; a filter value present in the URL query string overrides the stored value for that visit, and the toolbar's Reset clears the stored entry.

Every list view follows the same per-feature layout: `columns.tsx` (column defs) + a feature-level `data-table.tsx` wrapper that calls `useDataTable` and renders the shared `<DataTable>`.

Load-bearing decision: row navigation is owned by a single `onRowClick` on the `<DataTable>` wrapper. Cells render plain content and never links or router-push handlers.

Keyboard: `<DataTable>` makes each clickable row a tab stop that opens on Enter, so no cell needs a link. Name each row menu button after its row, as in "Actions for Vectorbase 2.0 launch".

Tried and reverted: a `<Link>`-based row pattern (`getRowHref` / `<RowLink>`) was tried and reverted. It required every cell to know about routing, broke visual consistency of cell content, and added a context provider per row. `onRowClick` is the canonical approach.

Accepted tradeoff: middle-click/cmd-click does not open a new tab. If a table needs that, add an explicit "open in new tab" affordance in the actions column rather than reintroducing per-cell links.

Other conventions:

- Clicks on interactive descendants (`a, button, input, select, textarea, [role='checkbox'], [role='menuitem']`) are ignored automatically; no `stopPropagation` needed.
- Row hover stays the shadcn default `muted/50`; do not override with another token.
- Always set `getRowId` to the stable backend id, not the array index.
- Columns declare `meta` (`label`, `placeholder`, `variant`, `icon`, `options`) to join the filter toolbar; without it a column doesn't appear in the filter menu.
- Actions column is last, with `enableSorting: false` and `enableHiding: false`.
- Selection-driven UI (bulk actions) belongs in an `<ActionBar>`, not the toolbar; reset selection with `table.resetRowSelection()` after the action completes.

## Forms

Stack: react-hook-form + Zod for client validation, next-safe-action for server mutations, the custom `Field` components (`src/components/ui/field.tsx`) for layout/errors.

- One shared Zod schema per feature in `schema.ts`, used both by the form's `zodResolver` and the server action's `.inputSchema()`.
- Always use `Controller` from react-hook-form, never `register()`. `Controller` gives access to `fieldState`, keeping field rendering consistent.
- Wrap every field in `Field` -> `FieldLabel` -> input -> `FieldError`.
- The `Field` components are lightweight, slot-based layout primitives that pair with `Controller`. They are NOT the shadcn `Form`/`FormField` components.
- Use `executeAsync` (not `execute`) from `useAction` so the submit handler can await the result.
- `isPending` disables the submit button and shows a `Loader2` spinner.
- Action errors surface via `toast.error(...)` in the `onError` callback, not inline.
- For multi-step forms, skip submission when the form is not dirty (`form.formState.isDirty`).
