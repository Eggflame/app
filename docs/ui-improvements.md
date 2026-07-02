# Campaign lifecycle UI — improvement plan

Findings from a full visual review of the redesigned campaign detail page
(branch `feat/redesign-campaign-lifecycle-ui`), captured across all ten
lifecycle states via the mock page. Each item is self-contained: problem,
where it is visible, exact changes, and how to verify.

## How to verify any item

The mock page renders the real components from in-memory fixtures and is
driven entirely by query params — no seeding needed:

```
/admin/campaigns/mock?status=&invoice=&deliverables=&released=&selfbilled=&fee=
```

- `status`: `draft | active | completed | cancelled`
- `invoice`: `none | draft | open | paid | uncollectible | void`
- `deliverables`, `released`: `none | partial | all`
- `selfbilled`: `none | partial | all | failed`
- `fee`: `1 | 0`

Key states referenced below:

| State | URL params |
| --- | --- |
| Invoice never created (error) | `status=active&invoice=none` |
| Invoice draft, nothing approved | `status=active&invoice=draft&deliverables=none` |
| Open invoice, partial approvals | `status=active&invoice=open&deliverables=partial` |
| Paid, all approved, none released | `status=active&invoice=paid&deliverables=all&released=none` |
| Completed, fully settled | `status=completed&invoice=paid&deliverables=all&released=all&selfbilled=all` |
| Self-billed failure | `status=completed&invoice=paid&deliverables=all&released=all&selfbilled=failed` |
| Uncollectible invoice | `status=active&invoice=uncollectible&deliverables=partial` |
| Cancelled | `status=cancelled` |

In-page action buttons on the mock call real server actions against fake IDs
and will error — use them only to check layout/pending states, not outcomes.

Relevant files:

- `src/features/campaigns/components/admin/campaign-lifecycle/index.tsx` — panel shell + cancelled state
- `src/features/campaigns/components/admin/campaign-lifecycle/timeline.tsx` — timeline rendering, markers, chips
- `src/features/campaigns/components/admin/campaign-lifecycle/build-steps.tsx` — step derivation (states, metas, actions)
- `src/features/campaigns/components/admin/campaign-lifecycle/lifecycle-actions.tsx` — activate/finalize/cancel dialogs
- `src/features/campaigns/components/admin/campaign-lifecycle/types.ts` — `Step`, `LifecycleContext`
- `src/features/campaigns/components/admin/campaign-settlement/` — invoice card, deliverables, payouts, bulk actions
- `src/features/campaigns/components/admin/campaign-lifecycle-mock.tsx` — fixtures/controls (update if `Step` shape changes)

Project conventions: pnpm, Biome (`pnpm lint`), no code comments unless a
constraint can't be expressed in code, no client-side logging, keep the
feature structure under `src/features/`.

---

## 1. Error steps must carry their resolution inline (highest priority) — ✅ Done

> **Done.** Added `adminRetryCampaignInvoiceAction` (reuses the `activation-invoice`
> idempotency key via the extracted `createCampaignActivationInvoice` helper) wired
> to a `RetryInvoiceButton` on the `invoiceIssuedStep` error branch;
> `invoiceSentStep` broken branch now links to Stripe and reads "Voided/Uncollectible
> — resolve in Stripe, then resync"; `selfBilledStep` error branch renders
> `RetrySelfBilledInvoiceButton` (via new `failedSelfBilledPayoutId` context field).

**Problem.** Three timeline states show a red "ACTION NEEDED" chip, but two of
them offer no action, and the third's action lives elsewhere on the page:

- *Invoice never created* (`invoice=none`, activated campaign): meta says
  "retry required" but there is no retry affordance anywhere.
- *Invoice uncollectible/void* (`invoice=uncollectible`): error step with no
  link to the invoice in Stripe, which is where the fix happens.
- *Self-billed failed* (`selfbilled=failed`): the retry button exists but only
  on the creator's payout card in the left column; the timeline flags the
  error without pointing at the fix.

**Changes** (all in `build-steps.tsx` unless noted):

1. `invoiceIssuedStep` error branch: add an `action` that retries invoice
   creation. Check `src/features/invoices/actions/` for an existing action
   that creates the Stripe invoice for an activated campaign; if none exists,
   add one (follow the next-safe-action + Zod schema pattern used by
   `adminFinalizeInvoiceAction`) that re-runs the same invoice-creation path
   activation uses. Wire it to a small outline button ("Retry invoice
   creation") in `lifecycle-actions.tsx`, mirroring `FinalizeInvoiceButton`
   (ConfirmDialog + `useAction` + toast + `router.refresh()`).
2. `invoiceSentStep` broken branch (`invoiceBroken`): set
   `linkHref: invoice?.stripeDashboardUrl` so the step title links to the
   invoice in Stripe, and extend the meta to say what to do ("Void/uncollectible
   — resolve in Stripe, then resync"). If `src/scripts/resync-invoice.ts` has a
   corresponding admin action, surface it as the step action.
3. `selfBilledStep` error branch: add
   `RetrySelfBilledInvoiceButton` (from
   `src/features/self-billed-invoices/components/admin/retry-button`) as the
   step `action` for the first failed payout. The context already counts
   failures; it needs the failed payout id — add `failedSelfBilledPayoutId` to
   `LifecycleContext` in `types.ts` and populate it in `buildSteps`.

**Verify.** Each of the three error-state URLs shows a button or link directly
inside the highlighted error step. No error step renders an "ACTION NEEDED"
chip without an adjacent affordance.

## 2. Only one step gets the full "current" highlight — ✅ Done

> **Done.** `timeline.tsx` computes `primaryIndex` (first `error`, else first
> `current`); only that step gets the `before:` highlight box and `aria-current`.
> Other current/error steps keep their marker, chip, and action but lose the box.

**Problem.** Because deliverable sign-off is intentionally decoupled from
payment, two or three steps are often `current` simultaneously (see
`invoice=draft` and `invoice=uncollectible` states). Each gets the full tinted
ring box, so the rail reads as "several things wrong at once", and the orange
current markers sit visually close to the red error markers.

**Changes.**

1. In `timeline.tsx`, compute the primary step: the first step whose state is
   `error`, else the first `current` step. Only the primary gets the
   `before:` highlight box treatment; other `current` steps keep the orange
   numbered marker and their action button but lose the box/ring.
2. Keep `aria-current="step"` only on the primary.
3. Do not change `build-steps.tsx` semantics — this is presentation only.

**Verify.** At `invoice=draft&deliverables=none`: "Invoice sent" (primary) has
the box; "Deliverables approved" still shows its button but no box. At
`invoice=uncollectible`: only the error step has a box.

## 3. Timestamps on every completed step — ✅ Done

> **Done.** Added nullable `activatedAt`/`completedAt` to `Campaign` (set inside
> `flipCampaignStatus` on the active/completed flips; `db:push` + `db:generate`
> run). "Invoice issued" now shows `invoice.createdAt`, "Activated" shows
> `activatedAt` (omitted when null for legacy rows), "Payouts released" shows the
> latest `transfer.created` (via new `latestTransferAt` context field). Mock
> fixtures carry the new dates; `activate.test.ts` updated for the new flip payload.

**Problem.** Only "Draft created" and "Invoice paid" show dates. A settlement
timeline should read as an audit trail.

**Changes.**

1. Use data already available: in `build-steps.tsx`, show
   `invoice.createdAt` on the done "Invoice issued" step (keep amount + due
   date), and on "Payouts released" show the latest `transfer.created` among
   released payouts.
2. For "Activated" and campaign completion there is no persisted timestamp.
   Add `activatedAt DateTime?` and `completedAt DateTime?` to `Campaign` in
   `prisma/schema.prisma`, set them in the status-transition action
   (`src/features/campaigns/actions/`, the transition handler), run
   `pnpm db:push` + `pnpm db:generate`. Render them on the "Activated" step
   and in the completed summary (item 4). Existing campaigns will show no
   date — render meta without a date when null, never a placeholder.
3. Format with `formatDate` from `@/lib/format`, matching the existing
   "Paid Jun 2, 2026" style.
4. Update the mock fixtures in `campaign-lifecycle-mock.tsx` so the new
   fields render on the mock page.

**Verify.** Completed state: every green step shows a date except ones whose
data is genuinely absent.

## 4. Progress-at-a-glance + completed summary — ✅ Done

> **Done.** `buildSteps` now returns `{ steps, ctx }` so the panel reuses the
> computed context. `index.tsx` shows `{doneCount} / {steps.length}` next to the
> (now `SectionLabel`) heading plus a 2px `bg-success` progress bar with
> `transition-[width]`. When all steps are done, a green "Fully settled" summary
> block renders collected total, to-creators total, and settlement date
> (`completedAt`, falling back to `latestTransferAt`).

**Problem.** The rail is titled "Settlement progress" but never says how far
along it is, and the fully-settled state has no payoff moment — the timeline
just ends.

**Changes** (in `campaign-lifecycle/index.tsx`):

1. Next to the heading, render `{doneCount} / {steps.length}` in
   `text-xs tabular-nums text-muted-foreground`, plus a 2px full-width
   progress bar under the heading (`bg-muted` track, `bg-success` fill,
   `transition-[width] duration-500`).
2. When every step is `done`, render a compact summary block above the
   timeline: green check icon, "Fully settled", and one muted line with
   collected total, paid-out total, and settlement date (derive from the same
   context values `buildSteps` uses — consider having `buildSteps` also
   return the computed context so the panel doesn't re-derive totals).

**Verify.** Completed state shows "8 / 8", full bar, and the summary block.
Partial states show the correct fraction.

## 5. Payout cards: kill the orphan-card layout — ✅ Done

> **Done.** `PayoutCard` → `PayoutRow`: the `sm:grid-cols-2` card grid is now a
> single-column `divide-y` list of compact rows (avatar + name + status badge,
> handle · payout mode · self-billed state on the subline, amount + FX subline
> right, action inline). All logic kept (eligibility gate, blocked-reason
> tooltip, retry button). Also landed **7.1** (the "Not releasable" trigger is now
> a focusable `<button>`) and **7.2** (FX rate `toFixed(4)`) as part of this
> rewrite. Per-line-item breakdown dropped from the row (redundant with the
> Deliverables list); the row shows the per-creator aggregate.

**Problem.** `payouts-section.tsx` uses `grid sm:grid-cols-2`; with an odd
creator count the last card sits alone next to dead space, and card bottoms
are ragged because only cross-currency cards render the FX line.

**Changes.** Switch to a single-column list of slimmer rows: avatar + name +
handle left; amount (+ order-currency subline when converted) right; status
badge and the footer row (payout mode · self-billed state · action) inline.
Keep all existing logic (eligibility gate, blocked-reason tooltip, retry
button) — this is a layout-only refactor of `PayoutCard`. Target row height
roughly half the current card height.

**Verify.** Three creators render as three equal-width rows with no dead
space in every state; the release/retry buttons and tooltips still work
(check `released=partial&selfbilled=partial` and `selfbilled=failed`).

## 6. Empty and terminal states — ✅ Done

> **Done.** New shared `EmptyCard` (`border-dashed` + muted lucide icon + title +
> when-it-appears hint) used by the invoice (`FileText`) and deliverables
> (`ClipboardCheck`) empty states. `CancelledPanel` now lists the unwind: brand
> invoice voided/deleted (from invoice status) and "Pending creator payouts
> removed".

**Problem.** "No buyer invoice yet." / "No deliverables yet." are bare
centered text in plain boxes; the cancelled state leaves the right rail
nearly empty and doesn't say what was unwound.

**Changes.**

1. Shared treatment for the two empty boxes (`invoice-card.tsx`,
   `deliverables-section.tsx`): `border-dashed`, a muted lucide icon
   (`FileText` / `ClipboardCheck`), the existing line as title, plus one
   muted sentence saying when it will appear ("Created automatically when
   the campaign is activated."). Extract a tiny `EmptyCard` component in
   `campaign-settlement/` if that avoids duplication.
2. `CancelledPanel` in `campaign-lifecycle/index.tsx`: below the existing
   text, list what the cancellation did, derived from props already passed to
   `CampaignLifecycle` — invoice voided/deleted (from invoice status),
   pending payouts removed (from payouts length). Keep it to two or three
   muted lines, not a table.

**Verify.** `invoice=none` shows the upgraded empty card; `status=cancelled`
right rail explains the unwind instead of dead space.

## 7. Small-print fixes — ✅ Done

> **Done.** 7.1 (focusable `<button>` tooltip trigger) and 7.2 (FX `toFixed(4)`)
> landed with item 5. 7.3: all section eyebrows use `SectionLabel`, chips/markers
> standardized on `text-[10px]`, the stray payouts `text-[11px]` data line moved
> to `text-xs`, and the three-tier micro scale is recorded in
> `docs/tech-stack/design-interface-decisions.md`. 7.4: the draft form container
> already has `pb-32`, which clears the `sticky bottom-0` `FormShell` footer — no
> change needed.

All quick, independent:

1. **Keyboard-inaccessible tooltip** — `payouts-section.tsx` "Not releasable":
   `TooltipTrigger asChild` wraps a plain `<span>`. Make it focusable
   (`tabIndex={0}`, add a subtle dotted underline so it reads as explainable)
   or render the blocked reason as visible muted text instead of a tooltip.
2. **FX rate precision** — same file: `toFixed(2)` → `toFixed(4)`
   (`1 EUR = 1.0800 USD`).
3. **Micro-typography drift** — `text-[10px]`, `text-[11px]`, `text-xs` and
   two tracking values (`tracking-[0.18em]`, `tracking-wider`) coexist across
   the timeline and settlement components. Standardize: section labels use
   `SectionLabel` (including the "Settlement progress" heading in
   `campaign-lifecycle/index.tsx`), chips/markers settle on one micro size.
   Record the choice in `docs/tech-stack/design-interface-decisions.md`.
4. **Draft form bottom padding** — with `status=draft`, scroll to the bottom
   and confirm the platform-fee row and totals clear the sticky
   "No unsaved changes" bar; if not, add bottom padding to the form container
   in `edit-campaign-form.tsx`.

## 8. Motion pass (do last — highest "feel" impact, touches everything) — ✅ Done

> **Done.** New shared `useRefreshTransition` hook (`src/hooks/`) wraps
> `router.refresh()` in a React transition; every action component
> (lifecycle-actions, bulk-actions, deliverables-section, self-billed retry) now
> keeps its pending flag as `action.isPending || isRefreshing` so buttons stay
> spinning until the refreshed UI renders. Timeline micro-motion: markers/line get
> `motion-safe:transition-colors`, the current-step marker gets a gentle
> `soft-pulse` sonar ring (custom keyframe in `globals.css`), and the "Action
> needed" chip fades in — all gated behind `motion-safe:`.
>
> A fully-generic `useActionWithRefresh` wrapper was avoided on purpose:
> `next-safe-action` doesn't cleanly export `StandardSchemaV1`, and a loosely-typed
> wrapper would erase per-call `onSuccess({ data })` typing. `useRefreshTransition`
> centralizes the actual repeated pattern (transition + refresh) with zero typing
> loss.

**Problem.** There are no transitions anywhere: every state change lands via
`router.refresh()` and pops. This is the largest gap vs Stripe/Linear.

**Changes.**

1. **Pending that lasts until the UI updates.** Every action component
   (`lifecycle-actions.tsx`, `bulk-actions.tsx`, `deliverables-section.tsx`,
   retry button) calls `router.refresh()` in `onSuccess` but drops its
   pending state immediately, so the button un-spins seconds before the page
   updates. Wrap the refresh in `useTransition` and treat
   `actionPending || isRefreshPending` as the pending flag. Extract one
   shared hook (e.g. `useActionWithRefresh` in the feature) instead of
   repeating the pattern in every component.
2. **Timeline micro-motion** (`timeline.tsx`):
   - Marker state changes: `transition-colors duration-300`.
   - Current-step marker: slow soft pulse — an absolutely-positioned
     `after:` ring using `animate-ping` at low opacity with a long duration
     (custom keyframes in `globals.css` if the default ping is too frantic).
   - Connector line fill: give done segments a `transition-colors
     duration-500` so the green sweep animates on refresh.
   - Highlight box + "ACTION NEEDED" chip: fade in (`animate-in fade-in`
     via tailwindcss-animate, already available through shadcn/ui).
3. **Reduced motion.** Gate the pulse and sweep behind
   `motion-safe:` variants.

**Verify.** On the real campaign page (not the mock — its buttons error),
approve a deliverable: the button stays pending until the new state renders,
then the marker/line transitions instead of popping. Toggle states rapidly on
the mock page to check the pulse and fades; enable "Reduce Motion" in macOS
and confirm the pulse is gone.

---

## Suggested order

1 → 2 (comprehension bugs) → 3 → 4 (audit trail + payoff) → 5 → 6 → 7
(layout/polish) → 8 (motion, last so it animates the final layout).

After each item: `pnpm lint`, `pnpm test`, then screenshot the affected mock
states at 1440px and compare against the state table above.
