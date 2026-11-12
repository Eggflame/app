"use client";

import { useAction } from "next-safe-action/hooks";
import { createContext, type ReactNode, useContext, useState } from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { SectionLabel } from "./section-label";

export const EDITOR_CONTAINER_CLASS =
  "border-input/50 bg-transparent hover:border-input hover:bg-muted/40 dark:hover:bg-input/30";

type FormValues = {
  brief: string;
  internalNotes: string;
};

const EditorContext = createContext<{
  control: Control<FormValues>;
  resetKey: number;
  locked: boolean;
  brief: string;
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
  locked,
  children,
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
  locked: boolean;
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
        data: locked
          ? { internalNotes: toNullable(values.internalNotes) }
          : {
              brief: toNullable(values.brief),
              internalNotes: toNullable(values.internalNotes),
            },
      });
      setResetKey((key) => key + 1);
    },
  });

  return (
    <EditorContext.Provider
      value={{
        control: form.control,
        resetKey,
        locked,
        brief: defaultValues.brief,
      }}
    >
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

export function ReadOnlyBrief({ markdown }: { markdown: string }) {
  return markdown.trim() === "" ? (
    <p className="text-sm text-muted-foreground">No brief</p>
  ) : (
    <RichTextContent markdown={markdown} className="text-base md:text-sm" />
  );
}

export function CampaignBriefField() {
  const { control, resetKey, locked, brief } = useCampaignEditor();

  if (locked) {
    return (
      <section>
        <SectionLabel>Brief</SectionLabel>
        <div className="mt-2">
          <ReadOnlyBrief markdown={brief} />
        </div>
      </section>
    );
  }

  return (
    <section>
      <SectionLabel>Brief</SectionLabel>
      <div className="mt-2">
        <Controller
          control={control}
          name="brief"
          render={({ field }) => (
            <RichTextEditor
              key={`brief-${resetKey}`}
              defaultMarkdown={field.value}
              onMarkdownChange={field.onChange}
              placeholder="What is this campaign about?"
              className="min-h-12"
              containerClassName={EDITOR_CONTAINER_CLASS}
              collapsible
            />
          )}
        />
      </div>
    </section>
  );
}

export function CampaignNotesField() {
  const { control, resetKey } = useCampaignEditor();

  return (
    <section>
      <SectionLabel>Internal notes</SectionLabel>
      <div className="mt-2">
        <Controller
          control={control}
          name="internalNotes"
          render={({ field }) => (
            <RichTextEditor
              key={`notes-${resetKey}`}
              defaultMarkdown={field.value}
              onMarkdownChange={field.onChange}
              placeholder="Notes for the team. Never shown to brands or creators."
              className="min-h-12"
              containerClassName={EDITOR_CONTAINER_CLASS}
            />
          )}
        />
      </div>
    </section>
  );
}
