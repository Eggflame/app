"use client";

import { Loader2, Pencil } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";

export function RenameCampaignPopover({
  campaignId,
  brandId,
  name,
}: {
  campaignId: string;
  brandId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(name);
  const { refresh, isRefreshing } = useRefreshTransition();

  const rename = useAction(adminUpdateCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign renamed");
      setOpen(false);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to rename campaign"),
  });
  const pending = rename.isPending || isRefreshing;
  const trimmed = value.trim();

  const save = () => {
    if (trimmed === "" || trimmed === name) return;
    rename.execute({ id: campaignId, brandId, data: { name: trimmed } });
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValue(name);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Rename campaign"
          className="shrink-0 text-muted-foreground/60 hover:text-foreground"
        >
          <Pencil className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2" align="start">
        <p className="text-xs font-medium text-muted-foreground">
          Rename campaign
        </p>
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
          }}
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending || trimmed === "" || trimmed === name}
            onClick={save}
          >
            {pending && <Loader2 className="size-3.5 animate-spin" />}
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
