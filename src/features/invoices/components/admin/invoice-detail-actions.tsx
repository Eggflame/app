"use client";

import {
  ExternalLink,
  Loader2,
  MoreVertical,
  Pencil,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { stripeDashboardUrl } from "@/config/stripe";
import {
  adminDeleteInvoiceAction,
  adminFinalizeInvoiceAction,
  adminVoidInvoiceAction,
} from "@/features/invoices/actions";
import { invoiceActionAvailability } from "@/features/invoices/display";
import { EditDraftInvoiceDialog } from "./edit-draft-invoice-dialog";

type ConfirmKind = "finalize" | "void" | "delete";

interface InvoiceDetailActionsProps {
  invoiceId: string;
  stripeInvoiceId: string;
  status: string;
  hostedInvoiceUrl: string | null;
  description: string | null;
  dueDate: Date | null;
}

export function InvoiceDetailActions({
  invoiceId,
  stripeInvoiceId,
  status,
  hostedInvoiceUrl,
  description,
  dueDate,
}: InvoiceDetailActionsProps) {
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const finalize = useAction(adminFinalizeInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice finalized");
      setConfirm(null);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to finalize invoice"),
  });
  const voidInv = useAction(adminVoidInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice voided");
      setConfirm(null);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to void invoice"),
  });
  const del = useAction(adminDeleteInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice deleted");
      setConfirm(null);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete invoice"),
  });

  const availability = invoiceActionAvailability(status);
  // Stripe only sets hostedInvoiceUrl on finalize, so drafts link to the
  // dashboard invoice page instead of the (nonexistent) customer-facing one.
  const stripeUrl =
    hostedInvoiceUrl ?? stripeDashboardUrl(`invoices/${stripeInvoiceId}`);

  const dialog =
    confirm === "finalize"
      ? {
          title: "Finalize invoice?",
          description:
            "This finalizes the invoice on Stripe and sends it to the brand. It cannot be reverted.",
          actionLabel: "Finalize",
          isPending: finalize.isPending,
          run: () => finalize.execute({ invoiceId }),
        }
      : confirm === "void"
        ? {
            title: "Void invoice?",
            description:
              "This voids the invoice on Stripe. It will no longer be collectible.",
            actionLabel: "Void",
            isPending: voidInv.isPending,
            run: () => voidInv.execute({ invoiceId }),
          }
        : confirm === "delete"
          ? {
              title: "Delete draft invoice?",
              description:
                "This permanently deletes the draft on Stripe and removes the local record.",
              actionLabel: "Delete",
              isPending: del.isPending,
              run: () => del.execute({ invoiceId }),
            }
          : null;

  return (
    <div className="flex items-center gap-3">
      {availability.finalize && (
        <Button size="sm" onClick={() => setConfirm("finalize")}>
          <Send />
          Finalize &amp; send
        </Button>
      )}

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

        {(availability.edit ||
          availability.voidInvoice ||
          availability.deleteInvoice) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="More invoice actions"
              >
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {availability.edit && (
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    setEditOpen(true);
                  }}
                >
                  <Pencil />
                  Edit draft
                </DropdownMenuItem>
              )}
              {availability.edit &&
                (availability.voidInvoice || availability.deleteInvoice) && (
                  <DropdownMenuSeparator />
                )}
              {availability.voidInvoice && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    setConfirm("void");
                  }}
                >
                  <XCircle />
                  Void invoice
                </DropdownMenuItem>
              )}
              {availability.deleteInvoice && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    setConfirm("delete");
                  }}
                >
                  <Trash2 />
                  Delete draft
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <AlertDialogContent>
          {dialog && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{dialog.title}</AlertDialogTitle>
                <AlertDialogDescription>
                  {dialog.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={dialog.isPending}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant={
                    confirm === "void" || confirm === "delete"
                      ? "destructive"
                      : "default"
                  }
                  disabled={dialog.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    dialog.run();
                  }}
                >
                  {dialog.isPending && (
                    <Loader2 className="size-3.5 animate-spin" />
                  )}
                  {dialog.actionLabel}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {availability.edit && (
        <EditDraftInvoiceDialog
          invoiceId={invoiceId}
          description={description}
          dueDate={dueDate}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
    </div>
  );
}
