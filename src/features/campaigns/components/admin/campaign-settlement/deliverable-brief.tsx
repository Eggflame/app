"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  campaignDateSchema,
  formatCampaignDateInput,
  parseCampaignDate,
} from "@/features/campaigns/schema";
import { adminEditDeliverableBriefAction } from "@/features/deliverables/actions";
import {
  isDeliverableOverdue,
  UTC_DATE_FORMAT_OPTIONS,
} from "@/features/deliverables/deadline";
import type { DeliverableStatus } from "@/features/deliverables/status";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { formatDate } from "@/lib/format";
import { EDITOR_CONTAINER_CLASS, ReadOnlyBrief } from "./campaign-editor";
import { SectionLabel } from "./section-label";

const deliverableBriefFormSchema = z.object({
  description: z.string(),
  deadline: campaignDateSchema.or(z.literal("")),
});

type DeliverableBriefFormValues = z.infer<typeof deliverableBriefFormSchema>;

export function DeliverableBrief({
  deliverableId,
  description,
  deadline,
  publishedUrl,
  status,
  locale,
  readOnly,
}: {
  deliverableId: string;
  description: string;
  deadline: Date | null;
  publishedUrl: string | null;
  status: DeliverableStatus | null;
  locale: string;
  readOnly: boolean;
}) {
  if (readOnly) {
    const overdue = isDeliverableOverdue({ deadline, publishedUrl, status });
    return (
      <div className="space-y-6">
        <section>
          <SectionLabel>Deadline</SectionLabel>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {deadline ? (
              <p className="text-sm tabular-nums">
                {formatDate(deadline, { locale, ...UTC_DATE_FORMAT_OPTIONS })}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No deadline</p>
            )}
            {overdue && <StatusBadge status="overdue" />}
          </div>
        </section>
        <section>
          <SectionLabel>Brief</SectionLabel>
          <div className="mt-2">
            <ReadOnlyBrief markdown={description} />
          </div>
        </section>
      </div>
    );
  }

  return (
    <BriefEditor
      deliverableId={deliverableId}
      description={description}
      deadline={deadline}
      publishedUrl={publishedUrl}
      status={status}
    />
  );
}

function BriefEditor({
  deliverableId,
  description,
  deadline,
  publishedUrl,
  status,
}: {
  deliverableId: string;
  description: string;
  deadline: Date | null;
  status: DeliverableStatus | null;
  publishedUrl: string | null;
}) {
  const defaultValues: DeliverableBriefFormValues = {
    description,
    deadline: formatCampaignDateInput(deadline),
  };
  const form = useForm<DeliverableBriefFormValues>({
    defaultValues,
    resolver: zodResolver(deliverableBriefFormSchema),
    mode: "onChange",
  });
  const [resetKey, setResetKey] = useState(0);
  const [savedDeadline, setSavedDeadline] = useState<Date | null>(deadline);

  const { executeAsync } = useAction(adminEditDeliverableBriefAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update the deliverable"),
  });

  const { handleSubmit, formShellProps } = useEditFormShell({
    form,
    defaultValues,
    save: async (values) => {
      const nextDeadline = values.deadline || null;
      const result = await executeAsync({
        deliverableId,
        description: values.description.trim(),
        deadline: nextDeadline,
      });
      if (result?.data) {
        setSavedDeadline(parseCampaignDate(nextDeadline));
      }
      setResetKey((key) => key + 1);
    },
  });

  const overdue = isDeliverableOverdue({
    deadline: savedDeadline,
    publishedUrl,
    status,
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section>
        <SectionLabel>Deadline</SectionLabel>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Controller
            control={form.control}
            name="deadline"
            render={({ field, fieldState }) => (
              <Field
                data-invalid={fieldState.invalid || undefined}
                className="w-auto"
              >
                <FieldLabel htmlFor="deliverable-deadline" className="sr-only">
                  Deadline
                </FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id="deliverable-deadline"
                    type="date"
                    className="h-8 w-40"
                    {...field}
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  {field.value && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-muted-foreground"
                      onClick={() => field.onChange("")}
                    >
                      Clear
                    </Button>
                  )}
                </div>
                {fieldState.error?.message ? (
                  <FieldError>{fieldState.error.message}</FieldError>
                ) : null}
              </Field>
            )}
          />
          {overdue && <StatusBadge status="overdue" />}
        </div>
      </section>

      <section>
        <SectionLabel>Brief</SectionLabel>
        <div className="mt-2">
          <Controller
            control={form.control}
            name="description"
            render={({ field }) => (
              <RichTextEditor
                label="Brief"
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
