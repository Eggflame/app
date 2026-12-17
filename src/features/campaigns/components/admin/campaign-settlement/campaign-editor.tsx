"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { createContext, type ReactNode, useContext, useState } from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { DatePicker } from "@/components/shared/date-picker";
import { FormShell } from "@/components/shared/form-shell";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { formatCampaignDateInput } from "@/features/campaigns/schema";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { cn } from "@/lib/utils";
import {
  CAMPAIGN_DESTINATION_HELP,
  type CampaignEditorValues,
  campaignEditorPayload,
  campaignEditorSchema,
} from "./campaign-editor-values";
import { SectionLabel } from "./section-label";

export const EDITOR_CONTAINER_CLASS =
  "border-input bg-transparent hover:bg-muted/40 dark:hover:bg-input/11";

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
  targetDate,
  destinationUrl,
  locked,
  children,
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
  targetDate: Date | null;
  destinationUrl: string | null;
  locked: boolean;
  children: ReactNode;
}) {
  const defaultValues: CampaignEditorValues = {
    brief: brief ?? "",
    internalNotes: internalNotes ?? "",
    targetDate: formatCampaignDateInput(targetDate),
    destinationUrl: destinationUrl ?? "",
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
              label="Brief"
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

export function CampaignTargetDateField() {
  const { control, locked } = useCampaignEditor();
  if (locked) return null;

  return (
    <section>
      <SectionLabel>Target go-live date</SectionLabel>
      <div className="mt-2">
        <Controller
          control={control}
          name="targetDate"
          render={({ field, fieldState }) => (
            <Field
              data-invalid={fieldState.invalid || undefined}
              className="w-48"
            >
              <FieldLabel htmlFor="campaign-target-date" className="sr-only">
                Target go-live date
              </FieldLabel>
              <DatePicker
                id="campaign-target-date"
                label="Target go-live date"
                clearable
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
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

export function CampaignDestinationField() {
  const { control, locked } = useCampaignEditor();
  if (locked) return null;

  return (
    <section>
      <SectionLabel>Campaign destination</SectionLabel>
      <div className="mt-2">
        <Controller
          control={control}
          name="destinationUrl"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid || undefined}>
              <FieldLabel htmlFor="campaign-destination" className="sr-only">
                Campaign destination
              </FieldLabel>
              <Input
                {...field}
                id="campaign-destination"
                type="text"
                inputMode="url"
                placeholder="https://brand.com/launch"
                className={cn("max-w-md", EDITOR_CONTAINER_CLASS)}
                aria-invalid={fieldState.invalid || undefined}
              />
              <FieldDescription>{CAMPAIGN_DESTINATION_HELP}</FieldDescription>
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
              label="Internal notes"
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
