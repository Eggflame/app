"use client";

import {
  ExternalLink,
  Loader2,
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
  adminDeleteInvoiceAction,
  adminFinalizeInvoiceAction,
  adminVoidInvoiceAction,
} from "@/features/invoices/actions";
import { EditDraftInvoiceDialog } from "./edit-draft-invoice-dialog";

type ConfirmKind = "finalize" | "void" | "delete";

interface InvoiceDetailActionsProps {
  invoiceId: string;
  status: string;
  hostedInvoiceUrl: string | null;
  description: string | null;
  dueDate: Date | null;
}

export function InvoiceDetailActions({
  invoiceId,
  status,
  hostedInvoiceUrl,
  description,
  dueDate,
}: InvoiceDetailActionsProps) {
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);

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

  const canFinalize = status === "draft";
  const canDelete = status === "draft";
  const canEdit = status === "draft";
  const canVoid = status === "open" || status === "uncollectible";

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
    <div className="flex items-center gap-2">
      {hostedInvoiceUrl && (
        <Button variant="outline" size="sm" asChild>
          <a href={hostedInvoiceUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink />
            View on Stripe
          </a>
        </Button>
      )}
      {canEdit && (
        <EditDraftInvoiceDialog
          invoiceId={invoiceId}
          description={description}
          dueDate={dueDate}
        >
          <Button variant="outline" size="sm">
            <Pencil />
            Edit draft
          </Button>
        </EditDraftInvoiceDialog>
      )}
      {canVoid && (
        <Button variant="outline" size="sm" onClick={() => setConfirm("void")}>
          <XCircle />
          Void
        </Button>
      )}
      {canDelete && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConfirm("delete")}
        >
          <Trash2 />
          Delete draft
        </Button>
      )}
      {canFinalize && (
        <Button size="sm" onClick={() => setConfirm("finalize")}>
          <Send />
          Finalize &amp; send
        </Button>
      )}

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
                  variant={confirm === "delete" ? "destructive" : "default"}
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
    </div>
  );
}
