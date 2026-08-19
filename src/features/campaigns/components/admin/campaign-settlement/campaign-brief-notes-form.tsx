"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { draftStorageKey } from "@/components/rich-text/draft-store";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { SectionLabel } from "./section-label";

const EDITOR_CONTAINER_CLASS = "border-transparent hover:border-input";

function toNullable(markdown: string): string | null {
  const trimmed = markdown.trim();
  return trimmed === "" ? null : trimmed;
}

type FormValues = {
  brief: string;
  internalNotes: string;
};

export function CampaignBriefNotesForm({
  campaignId,
  brandId,
  brief,
  internalNotes,
  updatedAt,
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
  updatedAt: number;
}) {
  const briefDraftKey = draftStorageKey("campaign", campaignId, "brief");
  const notesDraftKey = draftStorageKey(
    "campaign",
    campaignId,
    "internalNotes",
  );

  const defaultValues: FormValues = {
    brief: brief ?? "",
    internalNotes: internalNotes ?? "",
  };

  const form = useForm<FormValues>({ defaultValues });
  const [editorResetKey, setEditorResetKey] = useState(0);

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
      clearRichTextDraft(briefDraftKey);
      clearRichTextDraft(notesDraftKey);
    },
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionLabel>Brief</SectionLabel>
          <div className="mt-3">
            <Controller
              control={form.control}
              name="brief"
              render={({ field }) => (
                <RichTextEditor
                  key={`brief-${editorResetKey}`}
                  defaultMarkdown={field.value}
                  onMarkdownChange={field.onChange}
                  draftKey={briefDraftKey}
                  draftBaseline={updatedAt}
                  placeholder="Add a brief"
                  containerClassName={EDITOR_CONTAINER_CLASS}
                />
              )}
            />
          </div>
        </div>
        <div>
          <SectionLabel>Internal notes</SectionLabel>
          <div className="mt-3">
            <Controller
              control={form.control}
              name="internalNotes"
              render={({ field }) => (
                <RichTextEditor
                  key={`notes-${editorResetKey}`}
                  defaultMarkdown={field.value}
                  onMarkdownChange={field.onChange}
                  draftKey={notesDraftKey}
                  draftBaseline={updatedAt}
                  placeholder="Add a note (only visible to admins)"
                  containerClassName={EDITOR_CONTAINER_CLASS}
                />
              )}
            />
          </div>
        </div>
      </div>

      {formShellProps.isDirty && (
        <FormShell
          {...formShellProps}
          discardDisabled={formShellProps.submitPending}
          onDiscard={() => {
            clearRichTextDraft(briefDraftKey);
            clearRichTextDraft(notesDraftKey);
            formShellProps.onDiscard();
            setEditorResetKey((key) => key + 1);
          }}
        />
      )}
    </form>
  );
}
