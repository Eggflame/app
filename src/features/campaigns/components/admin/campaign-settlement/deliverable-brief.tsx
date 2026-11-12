"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminEditDeliverableBriefAction } from "@/features/deliverables/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { EDITOR_CONTAINER_CLASS, ReadOnlyBrief } from "./campaign-editor";
import { SectionLabel } from "./section-label";

export function DeliverableBrief({
  deliverableId,
  description,
  readOnly,
}: {
  deliverableId: string;
  description: string;
  readOnly: boolean;
}) {
  return (
    <section>
      <SectionLabel>Brief</SectionLabel>
      {readOnly ? (
        <div className="mt-2">
          <ReadOnlyBrief markdown={description} />
        </div>
      ) : (
        <BriefEditor deliverableId={deliverableId} description={description} />
      )}
    </section>
  );
}

function BriefEditor({
  deliverableId,
  description,
}: {
  deliverableId: string;
  description: string;
}) {
  const defaultValues = { description };
  const form = useForm({ defaultValues });
  const [resetKey, setResetKey] = useState(0);

  const { executeAsync } = useAction(adminEditDeliverableBriefAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update the brief"),
  });

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values) => {
      await executeAsync({
        deliverableId,
        description: values.description.trim(),
      });
      setResetKey((key) => key + 1);
    },
  });

  return (
    <form onSubmit={handleSubmit}>
      <div className="mt-2">
        <Controller
          control={form.control}
          name="description"
          render={({ field }) => (
            <RichTextEditor
              key={resetKey}
              defaultMarkdown={field.value}
              onMarkdownChange={field.onChange}
              placeholder="What should the creator deliver?"
              className="min-h-12"
              containerClassName={EDITOR_CONTAINER_CLASS}
              collapsible
            />
          )}
        />
      </div>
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
