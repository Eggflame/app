"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { cn } from "@/lib/utils";

type CtaProps = {
  fullWidth?: boolean;
  variant?: "default" | "outline" | "secondary";
  size?: "sm" | "default";
  className?: string;
};

export function ApproveAllDeliverablesButton({
  deliverableIds,
  fullWidth,
  variant = "default",
  size = "sm",
  className,
}: { deliverableIds: string[] } & CtaProps) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const [isPending, setIsPending] = useState(false);
  const { executeAsync } = useAction(adminApproveDeliverableAction);

  const approveAll = async () => {
    setIsPending(true);
    let ok = 0;
    let failed = 0;
    for (const deliverableId of deliverableIds) {
      const res = await executeAsync({ deliverableId });
      if (res?.serverError || res?.validationErrors) failed++;
      else ok++;
    }
    setIsPending(false);
    if (failed === 0) {
      toast.success(`Approved ${ok} deliverable${ok === 1 ? "" : "s"}`);
    } else {
      toast.warning(`Approved ${ok}, ${failed} failed`);
    }
    refresh();
  };

  const count = deliverableIds.length;

  return (
    <ConfirmDialog
      title="Approve all deliverables?"
      description="This signs off every pending deliverable. Creators on auto-payout whose invoice is already paid are released immediately — this can't be undone once a transfer fires."
      confirmLabel={`Approve ${count}`}
      onConfirm={approveAll}
      isPending={isPending || isRefreshing}
      trigger={
        <Button
          type="button"
          size={size}
          variant={variant}
          className={cn(fullWidth && "w-full", className)}
        >
          Approve all deliverables
        </Button>
      }
    />
  );
}

export function ReleaseAllPayoutsButton({
  payoutIds,
  amountLabel,
  fullWidth,
  variant = "default",
  size = "sm",
  className,
}: { payoutIds: string[]; amountLabel?: string } & CtaProps) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const { execute, isPending } = useAction(adminBulkReleasePayoutsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `Released ${data.succeeded} of ${data.attempted} — ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `Released ${data.succeeded} payout${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to release payouts");
    },
  });

  const count = payoutIds.length;

  return (
    <ConfirmDialog
      title={`Release ${count} payout${count === 1 ? "" : "s"}?`}
      description={`This transfers ${amountLabel ?? "the eligible payouts"} to creators via Stripe. This action cannot be undone.`}
      confirmLabel="Release now"
      onConfirm={() => execute({ payoutIds })}
      isPending={isPending || isRefreshing}
      trigger={
        <Button
          type="button"
          size={size}
          variant={variant}
          className={cn(fullWidth && "w-full", className)}
        >
          {amountLabel ? `Release ${amountLabel}` : "Release all eligible"}
        </Button>
      }
    />
  );
}
