"use client";

import { useAction } from "next-safe-action/hooks";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./section-label";

export const EDITOR_CONTAINER_CLASS =
  "border-transparent bg-transparent hover:border-input hover:bg-muted/40 dark:bg-transparent dark:hover:bg-input/30";
const COLLAPSED_BRIEF_PX = 128;

type FormValues = {
  brief: string;
  internalNotes: string;
};

const EditorContext = createContext<{
  control: Control<FormValues>;
  resetKey: number;
} | null>(null);

function useCampaignEditor() {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error("Campaign fields must render inside CampaignEditor");
  }
  return context;
}

function toNullable(markdown: string): string | null {
  const trimmed = markdown.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * One form for the brief and the internal notes even though they render in
 * different places on the page, so a single save bar covers both fields.
 */
export function CampaignEditor({
  campaignId,
  brandId,
  brief,
  internalNotes,
  children,
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
  children: ReactNode;
}) {
  const defaultValues: FormValues = {
    brief: brief ?? "",
    internalNotes: internalNotes ?? "",
  };

  const form = useForm<FormValues>({ defaultValues });
  const [resetKey, setResetKey] = useState(0);

  const { executeAsync } = useAction(adminUpdateCampaignAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update campaign"),
  });

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values) => {
      await executeAsync({
        id: campaignId,
        brandId,
        data: {
          brief: toNullable(values.brief),
          internalNotes: toNullable(values.internalNotes),
        },
      });
    },
  });

  return (
    <EditorContext.Provider value={{ control: form.control, resetKey }}>
      {children}
      <form onSubmit={handleSubmit} className="contents">
        <FormShell
          {...formShellProps}
          visible={formShellProps.isDirty}
          discardDisabled={formShellProps.submitPending}
          onDiscard={() => {
            formShellProps.onDiscard();
            setResetKey((key) => key + 1);
          }}
        />
      </form>
    </EditorContext.Provider>
  );
}

export function CampaignBriefField() {
  const { control, resetKey } = useCampaignEditor();
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setOverflowing(entry.contentRect.height > COLLAPSED_BRIEF_PX);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const collapsed = overflowing && !expanded;

  return (
    <section className="max-w-3xl">
      <div className="flex items-center justify-between">
        <SectionLabel>Brief</SectionLabel>
        {overflowing && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
      <div
        className={cn(
          "relative -mx-3 mt-1",
          collapsed && "max-h-32 overflow-hidden",
        )}
        onFocusCapture={() => setExpanded(true)}
      >
        <div ref={contentRef}>
          <Controller
            control={control}
            name="brief"
            render={({ field }) => (
              <RichTextEditor
                key={`brief-${resetKey}`}
                defaultMarkdown={field.value}
                onMarkdownChange={field.onChange}
                placeholder="Add a brief for the creators"
                className="min-h-12"
                containerClassName={EDITOR_CONTAINER_CLASS}
              />
            )}
          />
        </div>
        {collapsed && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent" />
        )}
      </div>
    </section>
  );
}

export function CampaignNotesField() {
  const { control, resetKey } = useCampaignEditor();

  return (
    <section>
      <SectionLabel>Internal notes</SectionLabel>
      <div className="-mx-3 mt-1">
        <Controller
          control={control}
          name="internalNotes"
          render={({ field }) => (
            <RichTextEditor
              key={`notes-${resetKey}`}
              defaultMarkdown={field.value}
              onMarkdownChange={field.onChange}
              placeholder="Add a note. Only admins see this."
              className="min-h-12"
              containerClassName={EDITOR_CONTAINER_CLASS}
            />
          )}
        />
      </div>
    </section>
  );
}
