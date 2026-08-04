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

const FixedToolbarPlugin = createPlatePlugin({
  key: "rich-text-fixed-toolbar",
  render: {
    beforeEditable: () => (
      <FixedToolbar>
        <EditorFixedToolbarButtons />
      </FixedToolbar>
    ),
  },
});

const FRAME_CLASS =
  "overflow-hidden rounded-lg border border-input bg-transparent transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50 dark:bg-input/30";

const DRAFT_WRITE_DELAY_MS = 500;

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
  containerClassName,
  defaultMarkdown,
  draftBaseline,
  draftKey,
  onMarkdownChange,
  placeholder,
}: {
  autoFocus?: boolean;
  className?: string;
  containerClassName?: string;
  defaultMarkdown: string;
  draftBaseline?: number;
  draftKey?: string;
  onMarkdownChange: (markdown: string) => void;
  placeholder?: string;
}) {
  const editor = usePlateEditor({
    plugins: [...BaseKit, FixedToolbarPlugin],
    value: () => resolveValue(defaultMarkdown),
  });

  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [showDraftBanner, setShowDraftBanner] = React.useState(false);
  const writeTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const initialMarkdownRef = React.useRef(defaultMarkdown);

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
      <Plate editor={editor} onChange={handleChange}>
        <EditorContainer className={cn(FRAME_CLASS, containerClassName)}>
          <Editor
            autoFocus={autoFocus}
            className={cn(
              "min-h-28 px-3 py-2.5 text-base md:text-sm",
              className,
            )}
            placeholder={placeholder}
            variant="none"
          />
        </EditorContainer>
      </Plate>
    </div>
  );
}
