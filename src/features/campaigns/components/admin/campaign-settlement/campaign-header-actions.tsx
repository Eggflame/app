"use client";

import {
  ArrowUpRight,
  Copy,
  FileText,
  MoreVertical,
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
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions";
import type { CampaignStatus } from "@/features/campaigns/status";

export type CampaignHeaderActionAvailability = {
  viewStripeInvoice: boolean;
  copyLink: boolean;
  cancel: boolean;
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
): CampaignHeaderActionAvailability {
  return {
    viewStripeInvoice: stripeInvoiceUrl != null,
    copyLink: true,
    cancel: status === "active",
  };
}

export function CampaignHeaderActions({
  campaignId,
  campaignStatus,
  stripeInvoiceUrl = null,
}: {
  campaignId: string;
  campaignStatus: CampaignStatus;
  stripeInvoiceUrl?: string | null;
}) {
  const [cancelOpen, setCancelOpen] = useState(false);

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => toast.success("Campaign cancelled"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to cancel campaign"),
  });

  const availability = campaignHeaderActionAvailability(
    campaignStatus,
    stripeInvoiceUrl,
  );

  if (
    !availability.viewStripeInvoice &&
    !availability.copyLink &&
    !availability.cancel
  ) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Campaign actions">
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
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
          {availability.cancel && (
            <>
              {(availability.viewStripeInvoice || availability.copyLink) && (
                <DropdownMenuSeparator />
              )}
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setCancelOpen(true)}
              >
                <XCircle />
                Cancel campaign
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              The brand invoice will be voided (or deleted if still a draft) and
              any pending creator payouts removed. A paid invoice must be
              refunded in Stripe first. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={transition.isPending}>
              Keep campaign
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={transition.isPending}
              onClick={() =>
                transition.execute({ campaignId, newStatus: "cancelled" })
              }
            >
              Cancel campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
