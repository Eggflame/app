"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";

interface ReleaseSinglePayoutButtonProps {
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
  disabled?: boolean;
}

export function ReleaseSinglePayoutButton({
  payoutId,
  creatorName,
  amountFormatted,
  disabled,
}: ReleaseSinglePayoutButtonProps) {
  const [open, setOpen] = useState(false);

  const { executeAsync, isPending } = useAction(adminReleaseSinglePayoutAction);

  async function release() {
    const result = await executeAsync({ payoutId });
    if (!result.data) {
      toast.error(result.serverError ?? "Failed to release payout");
      return;
    }
    toast.success(`Released ${amountFormatted} to ${creatorName}`);
    setOpen(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          disabled={disabled}
          aria-label={`Release ${amountFormatted} to ${creatorName}`}
        >
          Release {amountFormatted}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Release payout?</AlertDialogTitle>
          <AlertDialogDescription>
            This will transfer {amountFormatted} to {creatorName} via Stripe.
            This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={release} disabled={isPending}>
            {isPending && <SpinnerIcon className="size-3.5 animate-spin" />}
            Release {amountFormatted}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
