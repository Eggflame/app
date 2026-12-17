"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  ArchiveIcon,
  CancelIcon,
  CopyIcon,
  DeleteIcon,
  DuplicateIcon,
  ExternalLinkIcon,
  InvoicesIcon,
  MoreIcon,
  SpinnerIcon,
  UnarchiveIcon,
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
import {
  adminDuplicateCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import { DeleteDraftDialog } from "@/features/campaigns/components/admin/delete-draft-dialog";
import { useSetCampaignArchived } from "@/features/campaigns/components/admin/use-set-campaign-archived";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminVoidInvoiceAction } from "@/features/invoices/actions";
import { awaitRedirect } from "@/lib/await-redirect";
import { whenSucceeded } from "@/lib/when-succeeded";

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
  hasReleasedPayout = false,
): CampaignHeaderActionAvailability {
  return {
    duplicate: true,
    viewStripeInvoice: stripeInvoiceUrl != null,
    copyLink: true,
    voidInvoice:
      status === "active" && invoiceStatus === "open" && !hasReleasedPayout,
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
  hasReleasedPayout = false,
}: {
  campaignId: string;
  campaignStatus: CampaignStatus;
  brandId: string;
  stripeInvoiceUrl?: string | null;
  invoice?: { id: string; status: string | null } | null;
  archived?: boolean;
  hasReleasedPayout?: boolean;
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
    onSuccess: () => setVoidOpen(false),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to void invoice"),
  });

  const cancelCampaign = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => setCancelOpen(false),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to cancel campaign"),
  });

  const archive = useSetCampaignArchived(campaignId);

  const availability = campaignHeaderActionAvailability(
    campaignStatus,
    stripeInvoiceUrl,
    invoice?.status ?? null,
    archived,
    hasReleasedPayout,
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Campaign actions"
            disabled={duplicate.isPending || archive.isPending}
          >
            <MoreIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {availability.duplicate && (
            <DropdownMenuItem onSelect={duplicateCampaign}>
              <DuplicateIcon />
              Duplicate
            </DropdownMenuItem>
          )}
          {(availability.archive || availability.unarchive) && (
            <DropdownMenuItem onSelect={() => archive.setArchived(!archived)}>
              {archived ? <UnarchiveIcon /> : <ArchiveIcon />}
              {archived ? "Unarchive" : "Archive"}
            </DropdownMenuItem>
          )}
          {availability.duplicate &&
            (availability.viewStripeInvoice || availability.copyLink) && (
              <DropdownMenuSeparator />
            )}
          {availability.viewStripeInvoice && stripeInvoiceUrl && (
            <DropdownMenuItem asChild>
              <a href={stripeInvoiceUrl} target="_blank" rel="noreferrer">
                <InvoicesIcon />
                {invoice?.status === "draft"
                  ? "View Stripe draft"
                  : "View Stripe invoice"}
                <ExternalLinkIcon className="ml-auto size-3.5 text-muted-foreground" />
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
              <CopyIcon />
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
                  <CancelIcon />
                  Void invoice
                </DropdownMenuItem>
              )}
              {availability.cancelCampaign && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setCancelOpen(true)}
                >
                  <CancelIcon />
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
                <DeleteIcon />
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
                if (invoice)
                  void whenSucceeded(
                    voidInvoice.executeAsync({ invoiceId: invoice.id }),
                    () =>
                      toast.success("Invoice voided, campaign back in draft"),
                  );
              }}
            >
              {voidInvoice.isPending && (
                <SpinnerIcon className="size-4 animate-spin" />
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
                void whenSucceeded(
                  cancelCampaign.executeAsync({
                    campaignId,
                    newStatus: "cancelled",
                  }),
                  () => toast.success("Campaign cancelled"),
                );
              }}
            >
              {cancelCampaign.isPending && (
                <SpinnerIcon className="size-4 animate-spin" />
              )}
              Cancel campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
