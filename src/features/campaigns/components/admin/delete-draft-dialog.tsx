"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { adminDeleteCampaignAction } from "@/features/campaigns/actions";

interface DeleteDraftDialogProps {
  campaignId: string;
  brandId: string;
  /** Omit when controlling the dialog via `open`/`onOpenChange`. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Deletes a draft campaign, then returns to the campaigns list. Shared by the
 * header overflow menu and the draft footer so a draft can be deleted from
 * either place without duplicating the confirm copy or the action call.
 */
export function DeleteDraftDialog({
  campaignId,
  brandId,
  trigger,
  open,
  onOpenChange,
}: DeleteDraftDialogProps) {
  const router = useRouter();

  const deleteDraft = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Draft campaign deleted");
      router.push("/admin/campaigns");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete campaign"),
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      title="Delete this draft?"
      description="This draft campaign will be permanently deleted. This action cannot be undone."
      confirmLabel="Delete draft"
      variant="destructive"
      onConfirm={() => deleteDraft.execute({ id: campaignId, brandId })}
      isPending={deleteDraft.isPending}
    />
  );
}
