"use client";

import {
  Archive,
  ArchiveRestore,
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
import {
  adminDuplicateCampaignAction,
  adminSetCampaignArchivedAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import { DeleteDraftDialog } from "@/features/campaigns/components/admin/delete-draft-dialog";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminVoidInvoiceAction } from "@/features/invoices/actions";
import { awaitRedirect } from "@/lib/await-redirect";

export type CampaignHeaderActionAvailability = {
  duplicate: boolean;
  viewStripeInvoice: boolean;
  copyLink: boolean;
  voidInvoice: boolean;
  cancelCampaign: boolean;
  deleteDraft: boolean;
  archive: boolean;
  unarchive: boolean;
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
  archived = false,
): CampaignHeaderActionAvailability {
  return {
    duplicate: true,
    viewStripeInvoice: stripeInvoiceUrl != null,
    copyLink: true,
    voidInvoice: status === "active" && invoiceStatus === "open",
    cancelCampaign: status === "active",
    deleteDraft: status === "draft",
    archive: status !== "draft" && !archived,
    unarchive: status !== "draft" && archived,
  };
}

export function CampaignHeaderActions({
  campaignId,
  campaignStatus,
  brandId,
  stripeInvoiceUrl = null,
  invoice = null,
  archived = false,
}: {
  campaignId: string;
  campaignStatus: CampaignStatus;
  brandId: string;
  stripeInvoiceUrl?: string | null;
  invoice?: { id: string; status: string | null } | null;
  archived?: boolean;
}) {
  const [voidOpen, setVoidOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const duplicate = useAction(adminDuplicateCampaignAction);

  async function duplicateCampaign() {
    const outcome = await awaitRedirect(
      duplicate.executeAsync({ id: campaignId }),
    );
    if (outcome.redirected) {
      toast.success("Campaign duplicated");
      return;
    }
    toast.error(outcome.result.serverError ?? "Failed to duplicate campaign");
  }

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

  const setArchived = useAction(adminSetCampaignArchivedAction, {
    onSuccess: ({ input }) =>
      toast.success(
        input.archived ? "Campaign archived" : "Campaign unarchived",
      ),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update campaign"),
  });

  const availability = campaignHeaderActionAvailability(
    campaignStatus,
    stripeInvoiceUrl,
    invoice?.status ?? null,
    archived,
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Campaign actions"
            disabled={duplicate.isPending || setArchived.isPending}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {availability.duplicate && (
            <DropdownMenuItem onSelect={duplicateCampaign}>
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
                {invoice?.status === "draft"
                  ? "View Stripe draft"
                  : "View Stripe invoice"}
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
          {(availability.archive || availability.unarchive) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  setArchived.execute({ campaignId, archived: !archived })
                }
              >
                {archived ? <ArchiveRestore /> : <Archive />}
                {archived ? "Unarchive" : "Archive"}
              </DropdownMenuItem>
            </>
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

      <DeleteDraftDialog
        campaignId={campaignId}
        brandId={brandId}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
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
