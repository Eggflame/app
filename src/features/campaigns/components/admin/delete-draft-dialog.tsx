"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { adminDeleteCampaignAction } from "@/features/campaigns/actions";
import { whenSucceeded } from "@/lib/when-succeeded";

interface DeleteDraftDialogProps {
  campaignId: string;
  brandId: string;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function DeleteDraftDialog({
  campaignId,
  brandId,
  trigger,
  open,
  onOpenChange,
}: DeleteDraftDialogProps) {
  const router = useRouter();

  const deleteDraft = useAction(adminDeleteCampaignAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete campaign"),
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      title="Delete this draft?"
      description="This draft campaign and its Stripe draft invoice will be permanently deleted. This action cannot be undone."
      confirmLabel="Delete draft"
      variant="destructive"
      onConfirm={() =>
        whenSucceeded(
          deleteDraft.executeAsync({ id: campaignId, brandId }),
          () => {
            toast.success("Draft campaign deleted");
            router.push("/admin/campaigns");
          },
        )
      }
      isPending={deleteDraft.isPending}
    />
  );
}
