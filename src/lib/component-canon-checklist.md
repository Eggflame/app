# Component canon audit checklist

Run this per page during a page-sweep issue. A page is "swept" when every
applicable item is checked and `pnpm test` shows the page's files off the
exception list in `src/lib/component-canon.ts`.

## Statuses

- [ ] Lifecycle status renders via `StatusBadge`, never a raw `Badge` or a
      hand-assembled dot + text row
- [ ] Non-lifecycle "type" pills use a plain `secondary` `Badge`, not
      `StatusBadge`

## Detail header

- [ ] Page opens with `EntityHeader`, not a page-specific header
- [ ] The optional `status` badge slot is used for lifecycle state only
- [ ] Inline rename, if any, goes through `titleAction` + `InlineEditPopover`

## Editing

- [ ] One or two independent scalar fields edit through `InlineEditPopover`
- [ ] Multi-field sections edit through `useEditFormShell` + `FormShell`,
      batched, never per-field autosave
- [ ] Date fields use `DatePicker`, never a native date input

## Footers and actions

- [ ] Sticky footer uses `StickyFooter` with the correct `variant`
      (`save` or `actions`)
- [ ] The primary action, if any, leads the row; rare and destructive
      actions sit behind a single overflow menu
- [ ] Impossible actions are omitted from the menu, not shown disabled
      (the payout-style "temporarily blocked" primary is the one exception)

## Table cells

- [ ] Money columns use `MoneyCell`, not ad-hoc `formatCurrency` in a cell
- [ ] Date columns use `DateCell`, not ad-hoc `formatDate` in a cell
- [ ] Missing scalars render `Placeholder` (en dash), never a hand-typed
      em dash or bare hyphen
- [ ] The first data column uses `IdentityCell`; a parent name sits on its
      second line, not in its own column
- [ ] Other user text uses `TextCell`, never bare text in a cell
- [ ] A status with a date or detail uses `StateCell`
- [ ] Every `StatusBadge` and `StateCell` passes the `kind` of its object;
      a new status gets its label, tone and meaning in the status registry
- [ ] Columns follow the order select, identity, state, facts, date, money,
      action; the identity column has `minSize` and no `size`
- [ ] No decorative icon labels text in a cell; an icon is there only when
      its shape carries the state, as in `StatusBadge` and the Next up cell

## Empty states

- [ ] Page/tab-level empty states use `EmptyState variant="page"`
- [ ] Panel/table-level empty states use `EmptyState variant="panel"` with
      an icon

## Motion

- [ ] JS-driven motion draws durations and eases from
      `src/lib/motion-tokens.ts` via the primitives in
      `src/components/shared/motion.tsx`, never a raw duration or bezier
- [ ] Reduced motion is respected (inherited automatically through
      `useMotionTransition`, no manual opt-out needed)

## Sign-off

- [ ] `pnpm test` passes with this page's files removed from
      `CANON_EXCEPTIONS` in `src/lib/component-canon.ts`
