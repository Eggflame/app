"use client";

import { Loader2, Pencil } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { SectionLabel } from "./section-label";

export function CampaignNotes({
  campaignId,
  brandId,
  notes,
}: {
  campaignId: string;
  brandId: string;
  notes: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(notes ?? "");
  const { refresh, isRefreshing } = useRefreshTransition();

  const update = useAction(adminUpdateCampaignAction, {
    onSuccess: () => {
      toast.success("Internal notes saved");
      setEditing(false);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to save notes"),
  });
  const pending = update.isPending || isRefreshing;

  const startEditing = () => {
    setValue(notes ?? "");
    setEditing(true);
  };
  const save = () => {
    const trimmed = value.trim();
    update.execute({
      id: campaignId,
      brandId,
      data: { internalNotes: trimmed === "" ? null : trimmed },
    });
  };

  return (
    <section>
      <SectionLabel>Internal notes</SectionLabel>
      <div className="mt-3 rounded-lg border px-4 py-3">
        {editing ? (
          <div className="space-y-2">
            <Textarea
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Only visible to admins."
              rows={3}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
              <Button size="sm" disabled={pending} onClick={save}>
                {pending && <Loader2 className="size-3.5 animate-spin" />}
                Save
              </Button>
            </div>
          </div>
        ) : notes ? (
          <div className="flex items-start gap-1">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm">
              {notes}
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Edit internal notes"
              className="shrink-0 text-muted-foreground/60 hover:text-foreground"
              onClick={startEditing}
            >
              <Pencil className="size-3" />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={startEditing}
            className="w-full text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Add a note (only visible to admins)
          </button>
        )}
      </div>
    </section>
  );
}
