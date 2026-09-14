"use client";

import type { Value } from "platejs";
import { createPlatePlugin, Plate, usePlateEditor } from "platejs/react";
import * as React from "react";

import { AutoformatKit } from "@/components/editor/plugins/autoformat-kit";
import { BasicBlocksKit } from "@/components/editor/plugins/basic-blocks-kit";
import { BasicMarksKit } from "@/components/editor/plugins/basic-marks-kit";
import { LinkKit } from "@/components/editor/plugins/link-kit";
import { ListKit } from "@/components/editor/plugins/list-kit";
import { MarkdownKit } from "@/components/editor/plugins/markdown-kit";
import {
  deserializeMarkdown,
  serializeToMarkdown,
} from "@/components/rich-text/codec";
import {
  createDraftStore,
  type Draft,
  isDraftStale,
} from "@/components/rich-text/draft-store";
import { Button } from "@/components/ui/button";
import { Editor, EditorContainer } from "@/components/ui/editor";
import { FixedToolbar } from "@/components/ui/fixed-toolbar";
import { cn } from "@/lib/utils";

import { EditorFixedToolbarButtons } from "./editor-toolbar";
import { RichTextSlashKit } from "./slash-menu";

const BaseKit = [
  ...BasicBlocksKit,
  ...BasicMarksKit,
  ...ListKit,
  ...LinkKit,
  ...AutoformatKit,
  ...MarkdownKit,
  ...RichTextSlashKit,
];

const FocusToolbarPlugin = createPlatePlugin({
  key: "rich-text-focus-toolbar",
  render: {
    beforeEditable: () => (
      <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 group-focus-within/rich-text:grid-rows-[1fr]">
        <div className="min-h-0 overflow-hidden">
          <FixedToolbar>
            <EditorFixedToolbarButtons />
          </FixedToolbar>
        </div>
      </div>
    ),
  },
});

const FRAME_CLASS =
  "overflow-hidden rounded-lg border border-input bg-muted/40 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50 dark:bg-input/30";

const DRAFT_WRITE_DELAY_MS = 500;
const COLLAPSED_HEIGHT_PX = 128;

const draftStore = createDraftStore();

export function clearRichTextDraft(key: string): void {
  draftStore.clear(key);
}

function resolveValue(markdown: string): Value {
  const value = deserializeMarkdown(markdown);
  return value.length > 0 ? value : [{ children: [{ text: "" }], type: "p" }];
}

export function RichTextEditor({
  autoFocus,
  className,
  collapsible,
  containerClassName,
  defaultMarkdown,
  draftBaseline,
  draftKey,
  onMarkdownChange,
  placeholder,
}: {
  autoFocus?: boolean;
  className?: string;
  /** Collapses to a fixed height with a gradient and a Show more / Show less toggle, expanding on focus. */
  collapsible?: boolean;
  containerClassName?: string;
  defaultMarkdown: string;
  draftBaseline?: number;
  draftKey?: string;
  onMarkdownChange: (markdown: string) => void;
  placeholder?: string;
}) {
  const editor = usePlateEditor({
    plugins: [...BaseKit, FocusToolbarPlugin],
    value: () => resolveValue(defaultMarkdown),
  });

  const [expanded, setExpanded] = React.useState(false);
  const [overflowing, setOverflowing] = React.useState(false);
  const contentRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!collapsible) return;
    const element = contentRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setOverflowing(entry.contentRect.height > COLLAPSED_HEIGHT_PX);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [collapsible]);

  const collapsed = collapsible === true && overflowing && !expanded;

  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [showDraftBanner, setShowDraftBanner] = React.useState(false);
  const writeTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const initialMarkdownRef = React.useRef(defaultMarkdown);

  const lastEmittedMarkdownRef = React.useRef<string | undefined>(undefined);
  if (lastEmittedMarkdownRef.current === undefined) {
    lastEmittedMarkdownRef.current = serializeToMarkdown(
      resolveValue(defaultMarkdown),
    ).trim();
  }

  React.useEffect(() => {
    if (!draftKey) return;

    const storedDraft = draftStore.read(draftKey);
    if (storedDraft && storedDraft.markdown !== initialMarkdownRef.current) {
      setDraft(storedDraft);
      setShowDraftBanner(true);
    }
  }, [draftKey]);

  React.useEffect(() => {
    return () => {
      if (writeTimeoutRef.current) clearTimeout(writeTimeoutRef.current);
    };
  }, []);

  const handleChange = React.useCallback(() => {
    const markdown = serializeToMarkdown(editor.children as Value).trim();
    // Slate fires onChange for selection-only changes too, so skip no-op
    // updates rather than marking the field dirty for a click and a blur.
    if (markdown === lastEmittedMarkdownRef.current) return;
    lastEmittedMarkdownRef.current = markdown;

    onMarkdownChange(markdown);
    setShowDraftBanner(false);

    if (!draftKey) return;

    if (writeTimeoutRef.current) clearTimeout(writeTimeoutRef.current);
    writeTimeoutRef.current = setTimeout(() => {
      draftStore.write(draftKey, markdown);
    }, DRAFT_WRITE_DELAY_MS);
  }, [draftKey, editor, onMarkdownChange]);

  const handleRestore = React.useCallback(() => {
    if (!draft) return;
    editor.tf.setValue(resolveValue(draft.markdown));
    lastEmittedMarkdownRef.current = draft.markdown;
    onMarkdownChange(draft.markdown);
    setShowDraftBanner(false);
  }, [draft, editor, onMarkdownChange]);

  const handleDiscard = React.useCallback(() => {
    if (draftKey) draftStore.clear(draftKey);
    setShowDraftBanner(false);
  }, [draftKey]);

  const isStale =
    draft !== null &&
    draftBaseline !== undefined &&
    isDraftStale(draft, draftBaseline);

  const editorTree = (
    <Plate editor={editor} onChange={handleChange}>
      <EditorContainer
        className={cn(FRAME_CLASS, "group/rich-text", containerClassName)}
      >
        <Editor
          autoFocus={autoFocus}
          className={cn("min-h-28 px-3 py-2.5 text-base md:text-sm", className)}
          placeholder={placeholder}
          variant="none"
        />
      </EditorContainer>
    </Plate>
  );

  return (
    <div>
      {showDraftBanner && draft && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-md bg-muted px-3 py-2 text-sm">
          <div className="text-muted-foreground">
            <p>You have an unsaved draft from earlier.</p>
            {isStale && (
              <p className="text-xs">
                This campaign was updated after your draft was written.
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDiscard}
            >
              Discard
            </Button>
            <Button type="button" size="sm" onClick={handleRestore}>
              Restore
            </Button>
          </div>
        </div>
      )}
      {collapsible ? (
        <div
          data-slot="rich-text-collapse"
          className={cn("relative", collapsed && "max-h-32 overflow-hidden")}
          onFocusCapture={() => setExpanded(true)}
        >
          <div ref={contentRef}>{editorTree}</div>
          {collapsed && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent" />
          )}
        </div>
      ) : (
        editorTree
      )}
      {collapsible && overflowing && (
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        </div>
      )}
    </div>
  );
}
