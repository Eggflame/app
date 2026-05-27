"use client";

import { Loader2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";

interface ReleaseSinglePayoutButtonProps {
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
  disabled?: boolean;
  /** "icon" (default) shows a compact send icon for table rows; "labeled" shows a full primary button with amount; "plain" shows a small primary button labeled just "Release". */
  variant?: "icon" | "labeled" | "plain";
}

export function ReleaseSinglePayoutButton({
  payoutId,
  creatorName,
  amountFormatted,
  disabled,
  variant = "icon",
}: ReleaseSinglePayoutButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const { executeAsync, isPending } = useAction(
    adminReleaseSinglePayoutAction,
    {
      onSuccess: () => {
        toast.success(`Released ${amountFormatted} to ${creatorName}`);
        setOpen(false);
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to release payout");
      },
    },
  );

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      {variant === "labeled" ? (
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            disabled={disabled}
            aria-label={`Release payout to ${creatorName}`}
          >
            <Send />
            Release {amountFormatted}
          </Button>
        </AlertDialogTrigger>
      ) : variant === "plain" ? (
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            disabled={disabled}
            aria-label={`Release payout to ${creatorName}`}
          >
            Release
          </Button>
        </AlertDialogTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={`Release payout to ${creatorName}`}
              >
                <Send />
              </Button>
            </AlertDialogTrigger>
          </TooltipTrigger>
          <TooltipContent>Release {amountFormatted}</TooltipContent>
        </Tooltip>
      )}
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
          <AlertDialogAction
            onClick={() => executeAsync({ payoutId })}
            disabled={isPending}
          >
            {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Release {amountFormatted}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
