"use client";

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CopyPlus,
  MoreVertical,
  Trash2,
} from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  adminDeleteCampaignAction,
  adminDuplicateCampaignAction,
  adminSetCampaignArchivedAction,
} from "@/features/campaigns/actions";
import { awaitRedirect } from "@/lib/await-redirect";

interface CampaignRowMenuProps {
  campaignId: string;
  brandId: string;
  campaignName: string;
  isDraft: boolean;
  archived: boolean;
}

export function CampaignRowMenu({
  campaignId,
  brandId,
  campaignName,
  isDraft,
  archived,
}: CampaignRowMenuProps) {
  const [deleteOpen, setDeleteOpen] = useState(false);

  const duplicate = useAction(adminDuplicateCampaignAction);

  async function duplicateCampaign() {
    const outcome = await awaitRedirect(
      duplicate.executeAsync({ id: campaignId }),
    );
    if (outcome.redirected) {
      toast.success("Campaign duplicated");
      return;
    }
    toast.error(outcome.result.serverError ?? "Failed to duplicate campaign");
  }

  const deleteAction = useAction(adminDeleteCampaignAction, {
    onSuccess: () => toast.success("Campaign deleted successfully"),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to delete campaign");
    },
  });

  const setArchived = useAction(adminSetCampaignArchivedAction, {
    onSuccess: ({ input }) =>
      toast.success(
        input.archived ? "Campaign archived" : "Campaign unarchived",
      ),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update campaign");
    },
  });

  const isPending =
    duplicate.isPending || deleteAction.isPending || setArchived.isPending;

  return (
    <div className="flex justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{campaignName}</strong>. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteAction.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteAction.isPending}
              onClick={() => deleteAction.execute({ id: campaignId, brandId })}
            >
              Delete campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Open menu"
            className="text-muted-foreground"
            disabled={isPending}
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={duplicateCampaign}>
            <CopyPlus />
            Duplicate
          </DropdownMenuItem>
          {!isDraft && (
            <DropdownMenuItem
              onSelect={() =>
                setArchived.execute({ campaignId, archived: !archived })
              }
            >
              {archived ? <ArchiveRestore /> : <Archive />}
              {archived ? "Unarchive" : "Archive"}
            </DropdownMenuItem>
          )}
          {isDraft && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDeleteOpen(true)}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
