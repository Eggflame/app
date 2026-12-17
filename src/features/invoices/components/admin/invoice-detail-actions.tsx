"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  CancelIcon,
  DownloadIcon,
  ExternalLinkIcon,
  MoreIcon,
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminVoidInvoiceAction } from "@/features/invoices/actions";
import { invoiceActionAvailability } from "@/features/invoices/display";
import { whenSucceeded } from "@/lib/when-succeeded";

interface InvoiceDetailActionsProps {
  hasReleasedPayout: boolean;
  invoiceId: string;
  status: string;
  stripeUrl: string;
  invoicePdf: string | null;
}

export function InvoiceDetailActions({
  invoiceId,
  status,
  stripeUrl,
  invoicePdf,
  hasReleasedPayout,
}: InvoiceDetailActionsProps) {
  const [confirmVoid, setConfirmVoid] = useState(false);

  const voidInv = useAction(adminVoidInvoiceAction, {
    onSuccess: () => setConfirmVoid(false),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to void invoice"),
  });

  const availability = invoiceActionAvailability(status, hasReleasedPayout);
  const hasOverflowItems = Boolean(invoicePdf) || availability.voidInvoice;

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={stripeUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLinkIcon />
            View on Stripe
          </a>
        </Button>

        {hasOverflowItems && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Invoice actions"
                className="text-muted-foreground"
              >
                <MoreIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {invoicePdf && (
                <DropdownMenuItem asChild>
                  <a href={invoicePdf} target="_blank" rel="noreferrer">
                    <DownloadIcon />
                    Download PDF
                  </a>
                </DropdownMenuItem>
              )}
              {availability.voidInvoice && (
                <>
                  {invoicePdf && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setConfirmVoid(true)}
                  >
                    <CancelIcon />
                    Void invoice
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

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
                void whenSucceeded(
                  voidInv.executeAsync({ invoiceId }),
                  (data) =>
                    toast.success(
                      data?.reverted
                        ? "Invoice voided, campaign back in draft"
                        : "Invoice voided",
                    ),
                );
              }}
            >
              {voidInv.isPending && (
                <SpinnerIcon className="size-3.5 animate-spin" />
              )}
              Void
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
