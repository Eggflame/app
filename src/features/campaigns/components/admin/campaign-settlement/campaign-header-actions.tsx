"use client";

import { ArrowUpRight, MoreVertical } from "lucide-react";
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

export function CampaignHeaderActions({
  campaignId,
  stripeInvoiceUrl = null,
}: {
  campaignId: string;
  stripeInvoiceUrl?: string | null;
}) {
  const [cancelOpen, setCancelOpen] = useState(false);

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => toast.success("Campaign cancelled"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to cancel campaign"),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Campaign actions">
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {stripeInvoiceUrl && (
            <DropdownMenuItem asChild>
              <a href={stripeInvoiceUrl} target="_blank" rel="noreferrer">
                View Stripe invoice
                <ArrowUpRight className="ml-auto size-3.5 text-muted-foreground" />
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              navigator.clipboard.writeText(
                `${window.location.origin}/admin/campaigns/${campaignId}`,
              );
              toast.success("Campaign link copied");
            }}
          >
            Copy campaign link
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setCancelOpen(true)}
          >
            Cancel campaign
          </DropdownMenuItem>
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
