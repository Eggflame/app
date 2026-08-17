"use client";

import { Pencil } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { draftStorageKey } from "@/components/rich-text/draft-store";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { FormShell } from "@/components/shared/form-shell";
import { Button } from "@/components/ui/button";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useEditFormShell } from "@/hooks/use-edit-form-shell";
import { SectionLabel } from "./section-label";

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
  const [editing, setEditing] = useState(false);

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
      setEditing(false);
    },
  });

  if (!editing) {
    return (
      <section className="rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <SectionLabel>Brief &amp; internal notes</SectionLabel>
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" />
            Edit
          </Button>
        </div>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <ReadField
            label="Brief"
            markdown={brief}
            placeholder="Add a brief"
            onAdd={() => setEditing(true)}
          />
          <ReadField
            label="Internal notes"
            markdown={internalNotes}
            placeholder="Add a note"
            onAdd={() => setEditing(true)}
          />
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-8">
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
                />
              )}
            />
          </div>
        </div>
      </div>

      <FormShell
        {...formShellProps}
        discardDisabled={formShellProps.submitPending}
        onDiscard={() => {
          clearRichTextDraft(briefDraftKey);
          clearRichTextDraft(notesDraftKey);
          formShellProps.onDiscard();
          setEditorResetKey((key) => key + 1);
          setEditing(false);
        }}
      />
    </form>
  );
}

function ReadField({
  label,
  markdown,
  placeholder,
  onAdd,
}: {
  label: string;
  markdown: string | null;
  placeholder: string;
  onAdd: () => void;
}) {
  const trimmed = markdown?.trim();

  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="mt-1.5">
        {trimmed ? (
          <RichTextContent
            markdown={markdown ?? ""}
            className="text-sm leading-relaxed"
          />
        ) : (
          <button
            type="button"
            onClick={onAdd}
            className="text-sm text-muted-foreground/60 transition-colors hover:text-foreground"
          >
            {placeholder}
          </button>
        )}
      </div>
    </div>
  );
}
