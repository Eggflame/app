"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { adminEditDeliverableBriefAction } from "@/features/deliverables/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { EDITOR_CONTAINER_CLASS } from "./campaign-editor";
import { SectionLabel } from "./section-label";

export function DeliverableBrief({
  deliverableId,
  description,
  editable,
}: {
  deliverableId: string;
  description: string;
  editable: boolean;
}) {
  return (
    <section>
      <div className="flex items-center justify-between">
        <SectionLabel>Brief</SectionLabel>
        {editable && (
          <span className="text-xs text-muted-foreground">
            Editable until approved
          </span>
        )}
      </div>
      {editable ? (
        <BriefEditor deliverableId={deliverableId} description={description} />
      ) : description.trim() ? (
        <RichTextContent className="mt-3" markdown={description} />
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No brief</p>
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
    },
  });

  return (
    <form onSubmit={handleSubmit}>
      <div className="-mx-3 mt-1">
        <Controller
          control={form.control}
          name="description"
          render={({ field }) => (
            <RichTextEditor
              key={resetKey}
              defaultMarkdown={field.value}
              onMarkdownChange={field.onChange}
              placeholder="Add a brief for this deliverable"
              className="min-h-12"
              containerClassName={EDITOR_CONTAINER_CLASS}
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
