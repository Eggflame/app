"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { FormShell } from "@/components/shared/form-shell";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";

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
}: {
  campaignId: string;
  brandId: string;
  brief: string | null;
  internalNotes: string | null;
}) {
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
    },
  });

  return (
    <form onSubmit={handleSubmit}>
      <div className="space-y-10">
        <SectionShell
          title="Brief"
          description="What the creators are asked to make. Visible to them."
        >
          <Controller
            control={form.control}
            name="brief"
            render={({ field }) => (
              <RichTextEditor
                key={`brief-${editorResetKey}`}
                defaultMarkdown={field.value}
                onMarkdownChange={field.onChange}
                placeholder="Add a brief"
                containerClassName={EDITOR_CONTAINER_CLASS}
              />
            )}
          />
        </SectionShell>
        <SectionShell
          title="Internal notes"
          description="Only visible to admins."
        >
          <Controller
            control={form.control}
            name="internalNotes"
            render={({ field }) => (
              <RichTextEditor
                key={`notes-${editorResetKey}`}
                defaultMarkdown={field.value}
                onMarkdownChange={field.onChange}
                placeholder="Add a note"
                containerClassName={EDITOR_CONTAINER_CLASS}
              />
            )}
          />
        </SectionShell>
      </div>

      <FormShell
        {...formShellProps}
        visible={formShellProps.isDirty}
        discardDisabled={formShellProps.submitPending}
        onDiscard={() => {
          formShellProps.onDiscard();
          setEditorResetKey((key) => key + 1);
        }}
      />
    </form>
  );
}
