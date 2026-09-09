"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminUpdateOrganizationAction } from "@/features/admins/actions";
import { EDITOR_CONTAINER_CLASS } from "@/features/campaigns/components/admin/campaign-settlement/campaign-editor";
import { SectionLabel } from "@/features/campaigns/components/admin/campaign-settlement/section-label";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";

interface OrganizationNotesFormProps {
  organizationId: string;
  internalNotes: string | null;
}

type FormValues = {
  internalNotes: string;
};

function toNullable(markdown: string): string | null {
  const trimmed = markdown.trim();
  return trimmed === "" ? null : trimmed;
}

export function OrganizationNotesForm({
  organizationId,
  internalNotes,
}: OrganizationNotesFormProps) {
  const defaultValues: FormValues = { internalNotes: internalNotes ?? "" };
  const form = useForm<FormValues>({ defaultValues });
  const [resetKey, setResetKey] = useState(0);

  const { executeAsync } = useAction(adminUpdateOrganizationAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update organization"),
  });

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values) => {
      await executeAsync({
        id: organizationId,
        internalNotes: toNullable(values.internalNotes),
      });
    },
  });

  return (
    <form onSubmit={handleSubmit} className="contents">
      <section>
        <SectionLabel>Internal notes</SectionLabel>
        <div className="mt-2">
          <Controller
            control={form.control}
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
  );
}
