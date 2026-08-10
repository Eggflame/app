"use client";

import { Loader2 } from "lucide-react";
import { useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { draftStorageKey } from "@/components/rich-text/draft-store";
import {
  clearRichTextDraft,
  RichTextEditor,
} from "@/components/rich-text/rich-text-editor";
import { Button } from "@/components/ui/button";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { SectionLabel } from "./section-label";

function toNullable(markdown: string): string | null {
  const trimmed = markdown.trim();
  return trimmed === "" ? null : trimmed;
}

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

  const update = useOptimisticAction(adminUpdateCampaignAction, {
    currentState: { brief, internalNotes },
    updateFn: (state, input) => ({
      brief: input.data.brief !== undefined ? input.data.brief : state.brief,
      internalNotes:
        input.data.internalNotes !== undefined
          ? input.data.internalNotes
          : state.internalNotes,
    }),
    onSuccess: () => {
      clearRichTextDraft(briefDraftKey);
      clearRichTextDraft(notesDraftKey);
      toast.success("Campaign updated");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update campaign"),
  });

  const savedBrief = update.optimisticState.brief ?? "";
  const savedNotes = update.optimisticState.internalNotes ?? "";
  const [currentBrief, setCurrentBrief] = useState(savedBrief);
  const [currentNotes, setCurrentNotes] = useState(savedNotes);
  const [editorKey, setEditorKey] = useState(0);

  const dirty = currentBrief !== savedBrief || currentNotes !== savedNotes;
  const isPending = update.status === "executing";

  function handleSave() {
    update.execute({
      id: campaignId,
      brandId,
      data: {
        brief: toNullable(currentBrief),
        internalNotes: toNullable(currentNotes),
      },
    });
  }

  function handleCancel() {
    clearRichTextDraft(briefDraftKey);
    clearRichTextDraft(notesDraftKey);
    setCurrentBrief(savedBrief);
    setCurrentNotes(savedNotes);
    setEditorKey((key) => key + 1);
  }

  return (
    <section className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionLabel>Brief</SectionLabel>
          <div className="mt-3">
            <RichTextEditor
              key={`brief-${editorKey}`}
              defaultMarkdown={savedBrief}
              onMarkdownChange={setCurrentBrief}
              draftKey={briefDraftKey}
              draftBaseline={updatedAt}
              placeholder="Add a brief"
            />
          </div>
        </div>
        <div>
          <SectionLabel>Internal notes</SectionLabel>
          <div className="mt-3">
            <RichTextEditor
              key={`notes-${editorKey}`}
              defaultMarkdown={savedNotes}
              onMarkdownChange={setCurrentNotes}
              draftKey={notesDraftKey}
              draftBaseline={updatedAt}
              placeholder="Add a note (only visible to admins)"
            />
          </div>
        </div>
      </div>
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
    </section>
  );
}
