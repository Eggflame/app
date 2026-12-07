import { toast } from "sonner";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions";
import { adminUnapproveDeliverableAction } from "@/features/deliverables/actions";

function undoToast(message: string, onUndo: () => Promise<void>) {
  let clicked = false;
  const onClick = async () => {
    if (clicked) return;
    clicked = true;
    try {
      await onUndo();
    } catch {
      toast.error("Undo failed. Refresh and check.");
    }
  };
  toast.success(message, {
    duration: 10_000,
    action: { label: "Undo", onClick },
  });
}

export function approvedToast({
  deliverableId,
  creatorName,
  approvedAt,
  transferFired,
}: {
  deliverableId: string;
  creatorName: string;
  approvedAt: Date;
  transferFired: boolean;
}) {
  const message = `Approved ${creatorName}'s deliverable`;
  if (transferFired) {
    toast.success(message);
    return;
  }
  undoToast(message, async () => {
    const result = await adminUnapproveDeliverableAction({
      deliverableId,
      approvedAt,
    });
    if (!result?.data) {
      toast.error(result?.serverError ?? "Failed to un-approve deliverable");
      return;
    }
    toast.success(`Reverted ${creatorName}'s deliverable to pending`);
  });
}

export function archivedToast(campaignId: string, archivedAt: Date) {
  undoToast("Campaign archived", async () => {
    const result = await adminSetCampaignArchivedAction({
      campaignId,
      archived: false,
      archivedAt,
    });
    if (!result?.data) {
      toast.error(result?.serverError ?? "Failed to update campaign");
      return;
    }
    toast.success("Campaign unarchived");
  });
}
