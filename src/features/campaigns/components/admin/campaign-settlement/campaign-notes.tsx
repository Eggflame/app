"use client";

import { Loader2 } from "lucide-react";
import { useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/features/rich-text/components/rich-text-editor";
import { draftStorageKey } from "@/features/rich-text/draft-store";
import { SectionLabel } from "./section-label";

function normalize(value: string | null): string {
  return value ?? "";
}

export function CampaignNotes({
  campaignId,
  brandId,
  notes,
  updatedAt,
}: {
  campaignId: string;
  brandId: string;
  notes: string | null;
  updatedAt: number;
}) {
  const draftKey = draftStorageKey("campaign", campaignId, "internalNotes");

  const update = useOptimisticAction(adminUpdateCampaignAction, {
    currentState: { notes },
    updateFn: (_state, input) => ({ notes: input.data.internalNotes ?? null }),
    onSuccess: () => {
      clearRichTextDraft(draftKey);
      toast.success("Internal notes saved");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to save notes"),
  });

  const savedMarkdown = normalize(update.optimisticState.notes);
  const [currentMarkdown, setCurrentMarkdown] = useState(savedMarkdown);
  const [editorKey, setEditorKey] = useState(0);

  const dirty = currentMarkdown !== savedMarkdown;
  const isPending = update.status === "executing";

  function handleSave() {
    const trimmed = currentMarkdown.trim();
    update.execute({
      id: campaignId,
      brandId,
      data: { internalNotes: trimmed === "" ? null : trimmed },
    });
  }

  function handleCancel() {
    clearRichTextDraft(draftKey);
    setCurrentMarkdown(savedMarkdown);
    setEditorKey((key) => key + 1);
  }

  return (
    <section>
      <SectionLabel>Internal notes</SectionLabel>
      <div className="mt-3 space-y-2">
        <RichTextEditor
          key={editorKey}
          defaultMarkdown={savedMarkdown}
          onMarkdownChange={setCurrentMarkdown}
          draftKey={draftKey}
          draftBaseline={updatedAt}
          placeholder="Add a note (only visible to admins)"
        />
        {dirty && (
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCancel}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={isPending}>
              {isPending ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : null}
              Save
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
