"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { whenSucceeded } from "@/lib/when-succeeded";

export function ReleaseAnywayDialog({
  payoutId,
  creatorName,
  amountFormatted,
  open,
  onOpenChange,
}: {
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const release = useAction(adminReleaseSinglePayoutAction, {
    onSuccess: () => onOpenChange(false),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to release payout");
      onOpenChange(false);
    },
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Release before the brand pays?"
      description={`The brand invoice is not paid yet. This transfers ${amountFormatted} to ${creatorName} out of the platform's Stripe balance, which can hold funds from other campaigns' invoices. This action cannot be undone.`}
      confirmLabel="Release anyway"
      onConfirm={() =>
        whenSucceeded(
          release.executeAsync({ payoutId, allowUnpaidInvoice: true }),
          () => toast.success(`Released ${amountFormatted} to ${creatorName}`),
        )
      }
      isPending={release.isPending}
    />
  );
}
