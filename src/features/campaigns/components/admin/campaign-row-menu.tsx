"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  ArchiveIcon,
  DeleteIcon,
  DuplicateIcon,
  MoreIcon,
  UnarchiveIcon,
  WarningIcon,
} from "@/components/icons";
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
} from "@/features/campaigns/actions";
import { useSetCampaignArchived } from "@/features/campaigns/components/admin/use-set-campaign-archived";
import { awaitRedirect } from "@/lib/await-redirect";
import { whenSucceeded } from "@/lib/when-succeeded";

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
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to delete campaign");
    },
  });

  const archive = useSetCampaignArchived(campaignId);

  const isPending =
    duplicate.isPending || deleteAction.isPending || archive.isPending;

  return (
    <div className="flex justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive-tint text-destructive">
              <WarningIcon />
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
              onClick={() =>
                whenSucceeded(
                  deleteAction.executeAsync({ id: campaignId, brandId }),
                  () => toast.success("Campaign deleted successfully"),
                )
              }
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
            aria-label={`Actions for ${campaignName}`}
            className="text-muted-foreground"
            disabled={isPending}
          >
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={duplicateCampaign}>
            <DuplicateIcon />
            Duplicate
          </DropdownMenuItem>
          {!isDraft && (
            <DropdownMenuItem onSelect={() => archive.setArchived(!archived)}>
              {archived ? <UnarchiveIcon /> : <ArchiveIcon />}
              {archived ? "Unarchive" : "Archive"}
            </DropdownMenuItem>
          )}
          {isDraft && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDeleteOpen(true)}
            >
              <DeleteIcon />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
