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
      <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-(--duration-slow) ease-(--ease-out) group-focus-within/rich-text:grid-rows-[1fr]">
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
const COLLAPSED_HEIGHT_PX = 160;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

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
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const clipRef = React.useRef<HTMLDivElement>(null);
  const editableRef = React.useRef<HTMLDivElement>(null);
  const heightBeforeToggleRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!collapsible) return;
    const element = editableRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setOverflowing(element.offsetHeight > COLLAPSED_HEIGHT_PX);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [collapsible]);

  const setExpandedAnimated = React.useCallback((next: boolean) => {
    heightBeforeToggleRef.current =
      clipRef.current?.getBoundingClientRect().height ?? null;
    setExpanded(next);
  }, []);

  React.useLayoutEffect(() => {
    const from = heightBeforeToggleRef.current;
    heightBeforeToggleRef.current = null;
    const clip = clipRef.current;
    if (from === null || !clip) return;

    const wrapper = wrapperRef.current;
    if (!expanded && wrapper && wrapper.getBoundingClientRect().top < 0) {
      wrapper.scrollIntoView({ block: "center" });
    }

    if (prefersReducedMotion()) return;
    const to = clip.getBoundingClientRect().height;
    if (from === to) return;
    const { transitionDuration, transitionTimingFunction } =
      getComputedStyle(clip);
    const animation = clip.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      {
        duration: Number.parseFloat(transitionDuration) * 1000,
        easing: transitionTimingFunction,
      },
    );
    return () => animation.cancel();
  }, [expanded]);

  const expandOnFocus = React.useCallback(() => {
    if (!expanded) setExpandedAnimated(true);
  }, [expanded, setExpandedAnimated]);

  const collapsed = collapsible === true && overflowing && !expanded;
  const showToggle = collapsible === true && overflowing;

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
        onFocusCapture={collapsible ? expandOnFocus : undefined}
      >
        <div
          ref={clipRef}
          className={cn(
            "overflow-hidden transition-[mask-position] duration-(--duration-slower) ease-(--ease-in-out) motion-reduce:transition-none",
            showToggle &&
              "mask-[linear-gradient(to_bottom,black_calc(100%-4rem),transparent)] mask-size-[100%_calc(100%+4rem)] mask-no-repeat",
            collapsed ? "h-40 mask-position-[0_-4rem]" : "mask-position-[0_0]",
          )}
        >
          <Editor
            ref={editableRef}
            autoFocus={autoFocus}
            className={cn(
              "min-h-28 px-3 py-2.5 text-base md:text-sm",
              className,
              showToggle && expanded && "pb-12",
            )}
            placeholder={placeholder}
            variant="none"
          />
        </div>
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
          ref={wrapperRef}
          data-slot="rich-text-collapse"
          className="relative"
        >
          {editorTree}
          {showToggle && (
            <div className="pointer-events-none sticky bottom-16 z-10 flex h-0 items-end justify-center">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-expanded={expanded}
                onClick={() => setExpandedAnimated(!expanded)}
                className="pointer-events-auto mb-2 h-7 rounded-full bg-background px-3 text-xs shadow-sm"
              >
                {expanded ? "Show less" : "Show more"}
              </Button>
            </div>
          )}
        </div>
      ) : (
        editorTree
      )}
    </div>
  );
}
