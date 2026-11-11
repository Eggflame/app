"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions";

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
      toast.success(archived ? "Campaign archived" : "Campaign unarchived");
    });
  }

  return { isPending, setArchived };
}
