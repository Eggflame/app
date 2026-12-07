"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  InvoicesIcon,
  MoreIcon,
  SendIcon,
  SpinnerIcon,
} from "@/components/icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";

interface PayoutRowMenuProps {
  payoutId: string;
  creatorName: string;
  campaignName: string;
  amountFormatted: string;
  selfBilledInvoiceUrl: string | null;
  releasable: boolean;
}

export function PayoutRowMenu({
  payoutId,
  creatorName,
  campaignName,
  amountFormatted,
  selfBilledInvoiceUrl,
  releasable,
}: PayoutRowMenuProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { executeAsync, isPending } = useAction(adminReleaseSinglePayoutAction);

  async function release() {
    const result = await executeAsync({ payoutId });
    if (!result.data) {
      toast.error(result.serverError ?? "Failed to release payout");
      return;
    }
    toast.success(`Released ${amountFormatted} to ${creatorName}`);
    setConfirmOpen(false);
  }

  return (
    <div className="flex justify-end">
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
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

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${creatorName}, ${campaignName}`}
            className="text-muted-foreground"
            disabled={isPending}
          >
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!selfBilledInvoiceUrl}
            onSelect={() => {
              if (selfBilledInvoiceUrl) {
                window.open(selfBilledInvoiceUrl, "_blank", "noreferrer");
              }
            }}
          >
            <InvoicesIcon />
            View self-billed invoice
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!releasable}
            onSelect={(e) => {
              e.preventDefault();
              setConfirmOpen(true);
            }}
          >
            <SendIcon />
            Release payout
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
