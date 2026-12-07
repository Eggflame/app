"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions";
import { archivedToast } from "./undo-toasts";

export function useSetCampaignArchived(campaignId: string) {
  const [isPending, startTransition] = useTransition();

  function setArchived(archived: boolean) {
    startTransition(async () => {
      const result = await adminSetCampaignArchivedAction({
        campaignId,
        archived,
      });
      if (!result?.data) {
        toast.error(result?.serverError ?? "Failed to update campaign");
        return;
      }
      if (result.data.archivedAt) {
        archivedToast(campaignId, result.data.archivedAt);
        return;
      }
      toast.success("Campaign unarchived");
    });
  }

  return { isPending, setArchived };
}
