"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { createContext, type ReactNode, useContext, useState } from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { formatCampaignDateInput } from "@/features/campaigns/schema";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import {
  type CampaignEditorValues,
  campaignEditorPayload,
  campaignEditorSchema,
} from "./campaign-editor-values";
import { SectionLabel } from "./section-label";

export const EDITOR_CONTAINER_CLASS =
  "border-input/50 bg-transparent hover:border-input hover:bg-muted/40 dark:hover:bg-input/30";

const EditorContext = createContext<{
  control: Control<CampaignEditorValues>;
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

/**
 * One form for the brief and the internal notes even though they render in
 * different places on the page, so a single save bar covers both fields.
 */
export function CampaignEditor({
  campaignId,
  brandId,
  brief,
  internalNotes,
  startDate,
  endDate,
  locked,
  children,
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
  startDate: Date | null;
  endDate: Date | null;
  locked: boolean;
  children: ReactNode;
}) {
  const defaultValues: CampaignEditorValues = {
    brief: brief ?? "",
    internalNotes: internalNotes ?? "",
    startDate: formatCampaignDateInput(startDate),
    endDate: formatCampaignDateInput(endDate),
  };

  const form = useForm<CampaignEditorValues>({
    defaultValues,
    resolver: zodResolver(campaignEditorSchema),
    mode: "onChange",
  });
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
        data: campaignEditorPayload(values, locked),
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

export function CampaignPeriodField() {
  const { control, locked } = useCampaignEditor();
  if (locked) return null;

  return (
    <section>
      <SectionLabel>Campaign period</SectionLabel>
      <div className="mt-2 flex flex-wrap items-start gap-x-2 gap-y-1">
        <Controller
          control={control}
          name="startDate"
          rules={{ deps: ["endDate"] }}
          render={({ field, fieldState }) => (
            <Field
              data-invalid={fieldState.invalid || undefined}
              className="w-40"
            >
              <FieldLabel htmlFor="campaign-start-date" className="sr-only">
                Start date
              </FieldLabel>
              <Input
                id="campaign-start-date"
                type="date"
                className="h-8"
                {...field}
                aria-invalid={fieldState.invalid || undefined}
              />
              {fieldState.error?.message ? (
                <FieldError>{fieldState.error.message}</FieldError>
              ) : null}
            </Field>
          )}
        />
        <span aria-hidden className="leading-8 text-muted-foreground">
          –
        </span>
        <Controller
          control={control}
          name="endDate"
          render={({ field, fieldState }) => (
            <Field
              data-invalid={fieldState.invalid || undefined}
              className="w-40"
            >
              <FieldLabel htmlFor="campaign-end-date" className="sr-only">
                End date
              </FieldLabel>
              <Input
                id="campaign-end-date"
                type="date"
                className="h-8"
                {...field}
                aria-invalid={fieldState.invalid || undefined}
              />
              {fieldState.error?.message ? (
                <FieldError>{fieldState.error.message}</FieldError>
              ) : null}
            </Field>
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
