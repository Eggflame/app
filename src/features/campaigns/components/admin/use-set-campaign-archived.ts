"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions";

async function setCampaignArchived(campaignId: string, archived: boolean) {
  const result = await adminSetCampaignArchivedAction({ campaignId, archived });
  if (!result?.data) {
    toast.error(result?.serverError ?? "Failed to update campaign");
    return;
  }
  toast.success(archived ? "Campaign archived" : "Campaign unarchived", {
    action: {
      label: "Undo",
      onClick: () => {
        void setCampaignArchived(campaignId, !archived);
      },
    },
  });
}

export function useSetCampaignArchived(campaignId: string) {
  const [isPending, startTransition] = useTransition();

  function setArchived(archived: boolean) {
    startTransition(() => setCampaignArchived(campaignId, archived));
  }

  return { isPending, setArchived };
}
