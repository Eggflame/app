"use client";

import { ExternalLink, Loader2, XCircle } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { stripeDashboardUrl } from "@/config/stripe";
import { adminVoidInvoiceAction } from "@/features/invoices/actions";
import { invoiceActionAvailability } from "@/features/invoices/display";

interface InvoiceDetailActionsProps {
  invoiceId: string;
  stripeInvoiceId: string;
  status: string;
  hostedInvoiceUrl: string | null;
}

export function InvoiceDetailActions({
  invoiceId,
  stripeInvoiceId,
  status,
  hostedInvoiceUrl,
}: InvoiceDetailActionsProps) {
  const [confirmVoid, setConfirmVoid] = useState(false);

  const voidInv = useAction(adminVoidInvoiceAction, {
    onSuccess: ({ data }) => {
      toast.success(
        data?.reverted
          ? "Invoice voided, campaign back in draft"
          : "Invoice voided",
      );
      setConfirmVoid(false);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to void invoice"),
  });

  const availability = invoiceActionAvailability(status);
  const stripeUrl =
    hostedInvoiceUrl ?? stripeDashboardUrl(`invoices/${stripeInvoiceId}`);

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="link"
        size="sm"
        asChild
        className="text-muted-foreground hover:text-foreground"
      >
        <a href={stripeUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink />
          View on Stripe
        </a>
      </Button>

      {availability.voidInvoice && (
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => setConfirmVoid(true)}
        >
          <XCircle />
          Void invoice
        </Button>
      )}

      <AlertDialog
        open={confirmVoid}
        onOpenChange={(open) => !open && setConfirmVoid(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              This voids the invoice on Stripe. It will no longer be
              collectible. An active campaign returns to draft and its pending
              creator payouts are removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={voidInv.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={voidInv.isPending}
              onClick={(e) => {
                e.preventDefault();
                voidInv.execute({ invoiceId });
              }}
            >
              {voidInv.isPending && (
                <Loader2 className="size-3.5 animate-spin" />
              )}
              Void
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
