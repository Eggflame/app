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
import type { ReactNode } from "react";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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

  const availability = invoiceActionAvailability(status);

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

      {availability.edit.available ? (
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
      ) : (
        <DisabledActionButton
          icon={<Pencil />}
          label="Edit draft"
          reason={availability.edit.reason}
        />
      )}

      <div className="mx-1 h-5 w-px bg-border" />

      {availability.voidInvoice.available ? (
        <Button
          variant="destructive"
          size="sm"
          onClick={() => setConfirm("void")}
        >
          <XCircle />
          Void
        </Button>
      ) : (
        <DisabledActionButton
          variant="destructive"
          icon={<XCircle />}
          label="Void"
          reason={availability.voidInvoice.reason}
        />
      )}

      {availability.deleteInvoice.available ? (
        <Button
          variant="destructive"
          size="sm"
          onClick={() => setConfirm("delete")}
        >
          <Trash2 />
          Delete draft
        </Button>
      ) : (
        <DisabledActionButton
          variant="destructive"
          icon={<Trash2 />}
          label="Delete draft"
          reason={availability.deleteInvoice.reason}
        />
      )}

      <div className="mx-1 h-5 w-px bg-border" />

      {availability.finalize.available ? (
        <Button size="sm" onClick={() => setConfirm("finalize")}>
          <Send />
          Finalize &amp; send
        </Button>
      ) : (
        <DisabledActionButton
          icon={<Send />}
          label="Finalize & send"
          reason={availability.finalize.reason}
        />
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
    </div>
  );
}

function DisabledActionButton({
  icon,
  label,
  reason,
  variant = "outline",
}: {
  icon: ReactNode;
  label: string;
  reason: string | null;
  variant?: "outline" | "destructive";
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span>
          <Button variant={variant} size="sm" disabled>
            {icon}
            {label}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}
