# Rich text

Notion-style rich text editing for campaign briefs and internal notes, built on Plate (`platejs`). Covers storage, the Markdown codec's legacy behavior, and the local draft-restore design. See `src/components/rich-text/` for the implementation.

## Design decisions (from the issue #168 prototype, Aug 2026)

A three-variant UI prototype settled these, deviating from the PRD's stated direction:

- Framed editor with a persistent fixed toolbar (undo/redo, H1-H3, bold/italic, three list types, blockquote, divider, link). No floating selection toolbar. Slash menu and Markdown autoformat stay.
- The internal notes card has no edit mode: the editor is always mounted and editable, Save/Cancel appear only while the content differs from the saved value. Saving stays explicit.
- The frame uses the app's standard input focus treatment (`border-ring` + `ring-ring/50`), not the Plate registry's brand ring.
- Gotcha for future Plate registry pulls: registry components import from the standalone `@radix-ui/react-*` packages while the app uses the unified `radix-ui` package. Mixing the two in one tree (as the pulled `toolbar.tsx` did for Tooltip) splits the React context and crashes portals; rewire pulled components to the app's `@/components/ui` primitives.
- Second gotcha: registry pulls install the full Plate plugin catalog (tables, math, media, TOC, AI, docx import, and their transitive deps like `pdf-lib` and `react-player`). The app deliberately keeps only the packages its kits import — `platejs`, `@platejs/basic-nodes`, `combobox`, `floating`, `indent`, `link`, `list`, `markdown`, `slash-command` — plus `remark-gfm`. After a pull, prune `package.json` back to that set and strip unused insert helpers from `editor/transforms.ts`.

## Lazy loading

`RichTextEditor` (`rich-text-editor.tsx`) is a thin client wrapper that loads the Plate implementation (`plate-rich-text-editor.tsx`) with `next/dynamic` and `ssr: false`, so routes that never render an editor do not download it. While it loads, a placeholder keeps the frame's size and shows the caller's `containerClassName`, so the layout does not jump.

- Never import `plate-rich-text-editor.tsx` or anything from `@/components/ui/editor` into code that is not itself lazy. Helpers that forms need on every render (`clearRichTextDraft`, `draftStorageKey`) live in `draft-store.ts`, which has no Plate dependency.
- `RichTextContent` (the read-only renderer) imports Plate's static kit eagerly. Pages that show it, like the campaign detail page, still ship Plate's core chunk but not the editor.

## Storage

Rich text fields (`Campaign.brief`, `Campaign.internalNotes`) stay `String?` columns. No migration was needed: Markdown is a superset of plain text, so every existing plain-text value is already valid Markdown and opens in the editor unchanged.

## Codec

`src/components/rich-text/codec.ts` exposes `deserializeMarkdown` (Markdown to a Plate `Value`) and `serializeToMarkdown` (`Value` back to Markdown), both built on `@platejs/markdown`.

Legacy compatibility, exercised in `codec.test.ts`:

- A single newline in legacy plain text (`"line1\nline2\nline3"`) survives as a hard break inside one text node, not a paragraph split. A blank line still starts a new paragraph.
- An empty document (or one made only of blank paragraphs) always serializes to the empty string `""`, never whitespace. This is what lets save logic do a plain `trim() === "" ? null : trimmed` check.
- Normalization is one-way and stabilizes on first save: bullet lists written with `-` become `*`, and italics written as `*text*` become `_text_`. Round-tripping the normalized output a second time is a no-op (asserted by `assertStableAfterOneNormalization`).

Callers should expect a saved value's Markdown to differ slightly from what a legacy row originally contained, but always in this same direction, and never on the second save.

## Collapsible fields

`collapsible` on `RichTextEditor` clips long content to a fixed height (160px) with a Show more / Show less pill floating at the bottom centre of the frame (the shadcn "View Code" pattern). It only kicks in once the rendered editable actually overflows, measured with a `ResizeObserver`, so short content renders a plain frame with no toggle.

- The clipping happens on a wrapper inside the bordered frame, not around it, so the frame keeps its bottom border and rounded corners while collapsed. The fade is a CSS mask on that same wrapper rather than an overlay painted in a guessed surface colour, so the text fades into whatever the frame's background actually is.
- Toggling animates: the clip wrapper's height is animated with the Web Animations API from its measured height before the state change to the height after (a FLIP), and the mask slides off the bottom edge with a `mask-position` transition. The height animation and the mask slide run on the `--duration-slower` and `--ease-in-out` tokens from `globals.css` (a morph of a visible element, so ease-in-out keeps the motion readable across the whole duration); the height animation reads its timing from the wrapper's computed transition so there is one source. The toolbar reveal is an entrance and stays on `--duration-slow` and `--ease-out`. Both are skipped under `prefers-reduced-motion`.
- Expanding happens on a toggle click or on focusing the editor frame, so a click into clipped text never leaves the caret hidden. The focus handler sits on the frame, not around the pill: a click on the pill focuses it first, and a focus handler that wrapped the pill would expand on focus and collapse again on the click.
- The pill is `position: sticky` in both states, so it stays reachable near the bottom of the viewport on a long brief. It sits above the sticky save footer rather than at the very bottom, since the footer is visible exactly when the field is being edited.
- Collapsing again is explicit (Show less) or happens on save: the three call sites (active campaign brief, draft campaign brief, deliverable brief) bump the editor's `key` after a successful save, the same remount they already use for Discard, which brings the field back to its collapsed state with the saved content. Show less from deep inside a long brief scrolls the collapsed field back into view, so the reader is not left staring at whatever moved up to fill the gap. Blur deliberately does not collapse: it would shift the layout under the pointer when reaching for the save bar and lose the reader's place when clicking elsewhere on the page.

## Draft restore

`src/components/rich-text/draft-store.ts` and the `draftKey`/`draftBaseline` props on `RichTextEditor` implement a `localStorage` safety net, not an autosave feature:

- Writes are debounced (500ms) and keyed by `draftStorageKey(record, id, field)`, e.g. `eggflame:draft:campaign:<id>:brief`.
- On mount, if a stored draft's Markdown differs from the field's current value, the editor shows a banner offering Restore or Discard rather than silently overwriting anything.
- Staleness is judged against the record's `updatedAt`, passed in as `draftBaseline` (epoch ms): `isDraftStale` flags a draft as stale when the record was updated after the draft was written, meaning someone else likely saved over it. The banner surfaces this but still lets the user restore if they want.
- Explicit save (the form's submit action) is unchanged: it writes the field value to the database exactly as before, with no debouncing or draft indirection in the write path.
- Conflict resolution is last-write-wins, same as the rest of the admin app. Drafts don't merge; they only offer the local browser's last-known text back to the user.
- A successful save clears the draft via `clearRichTextDraft(key)` so a stale banner can't reappear for content that's already been saved. Explicit revert paths (the notes card's Cancel, the edit form's Discard changes) clear it too, since the user just rejected that content.
- The banner hides as soon as the user edits: the debounced write overwrites the stored draft with the current content, so Restore would be a no-op from that point on.
