"use client";

import {
  ArrowUpRight,
  Ban,
  Copy,
  CopyPlus,
  FileText,
  Loader2,
  MoreVertical,
  Trash2,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import {
  adminDeleteCampaignAction,
  adminDuplicateCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminVoidInvoiceAction } from "@/features/invoices/actions";

export type CampaignHeaderActionAvailability = {
  duplicate: boolean;
  viewStripeInvoice: boolean;
  copyLink: boolean;
  voidInvoice: boolean;
  cancelCampaign: boolean;
  deleteDraft: boolean;
};

/**
 * Per-action availability for the campaign detail overflow menu (#196): each
 * action is gated on its own rule instead of hiding the whole menu for
 * non-active campaigns, which used to hide "Copy campaign link" for
 * draft/completed/cancelled campaigns as a side effect even though the link
 * it copies (the campaign detail page) is valid regardless of status.
 */
export function campaignHeaderActionAvailability(
  status: CampaignStatus,
  stripeInvoiceUrl: string | null,
  invoiceStatus: string | null = null,
): CampaignHeaderActionAvailability {
  return {
    duplicate: true,
    viewStripeInvoice: stripeInvoiceUrl != null,
    copyLink: true,
    voidInvoice: status === "active" && invoiceStatus === "open",
    cancelCampaign: status === "active",
    deleteDraft: status === "draft",
  };
}

export function CampaignHeaderActions({
  campaignId,
  campaignStatus,
  brandId,
  stripeInvoiceUrl = null,
  invoice = null,
}: {
  campaignId: string;
  campaignStatus: CampaignStatus;
  brandId: string;
  stripeInvoiceUrl?: string | null;
  invoice?: { id: string; status: string | null } | null;
}) {
  const router = useRouter();
  const [voidOpen, setVoidOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const duplicate = useAction(adminDuplicateCampaignAction, {
    onSuccess: ({ data }) => {
      toast.success("Campaign duplicated");
      if (data) router.push(`/admin/campaigns/${data.campaign.id}`);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to duplicate campaign"),
  });

  const voidInvoice = useAction(adminVoidInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice voided, campaign back in draft");
      setVoidOpen(false);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to void invoice"),
  });

  const cancelCampaign = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign cancelled");
      setCancelOpen(false);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to cancel campaign"),
  });

  const deleteDraft = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Draft campaign deleted");
      router.push("/admin/campaigns");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete campaign"),
  });

  const availability = campaignHeaderActionAvailability(
    campaignStatus,
    stripeInvoiceUrl,
    invoice?.status ?? null,
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Campaign actions"
            disabled={duplicate.isPending || deleteDraft.isPending}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {availability.duplicate && (
            <DropdownMenuItem
              onSelect={() => duplicate.execute({ id: campaignId })}
            >
              <CopyPlus />
              Duplicate
            </DropdownMenuItem>
          )}
          {availability.duplicate &&
            (availability.viewStripeInvoice || availability.copyLink) && (
              <DropdownMenuSeparator />
            )}
          {availability.viewStripeInvoice && stripeInvoiceUrl && (
            <DropdownMenuItem asChild>
              <a href={stripeInvoiceUrl} target="_blank" rel="noreferrer">
                <FileText />
                View Stripe invoice
                <ArrowUpRight className="ml-auto size-3.5 text-muted-foreground" />
              </a>
            </DropdownMenuItem>
          )}
          {availability.copyLink && (
            <DropdownMenuItem
              onSelect={() => {
                navigator.clipboard.writeText(
                  `${window.location.origin}/admin/campaigns/${campaignId}`,
                );
                toast.success("Campaign link copied");
              }}
            >
              <Copy />
              Copy campaign link
            </DropdownMenuItem>
          )}
          {(availability.voidInvoice || availability.cancelCampaign) && (
            <>
              {(availability.viewStripeInvoice || availability.copyLink) && (
                <DropdownMenuSeparator />
              )}
              {availability.voidInvoice && invoice && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setVoidOpen(true)}
                >
                  <Ban />
                  Void invoice
                </DropdownMenuItem>
              )}
              {availability.cancelCampaign && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setCancelOpen(true)}
                >
                  <XCircle />
                  Cancel campaign
                </DropdownMenuItem>
              )}
            </>
          )}
          {availability.deleteDraft && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleteOpen(true)}
              >
                <Trash2 />
                Delete draft
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this draft?"
        description="This draft campaign will be permanently deleted. This action cannot be undone."
        confirmLabel="Delete draft"
        variant="destructive"
        onConfirm={() => deleteDraft.execute({ id: campaignId, brandId })}
        isPending={deleteDraft.isPending}
      />

      <AlertDialog open={voidOpen} onOpenChange={setVoidOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void the brand invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              The campaign returns to draft so line items, fees and the
              reference ID become editable again, and its pending creator
              payouts are removed. The voided invoice stays on record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={voidInvoice.isPending}>
              Keep invoice
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={voidInvoice.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (invoice) voidInvoice.execute({ invoiceId: invoice.id });
              }}
            >
              {voidInvoice.isPending && (
                <Loader2 className="size-4 animate-spin" />
              )}
              Void invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              The brand invoice will be voided and any pending creator payouts
              removed. A paid invoice must be refunded in Stripe first. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelCampaign.isPending}>
              Keep campaign
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={cancelCampaign.isPending}
              onClick={(e) => {
                e.preventDefault();
                cancelCampaign.execute({ campaignId, newStatus: "cancelled" });
              }}
            >
              {cancelCampaign.isPending && (
                <Loader2 className="size-4 animate-spin" />
              )}
              Cancel campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
