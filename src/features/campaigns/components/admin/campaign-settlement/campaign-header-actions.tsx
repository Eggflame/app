"use client";

import { MoreHorizontal } from "lucide-react";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";

export function CampaignHeaderActions({ campaignId }: { campaignId: string }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const { refresh, isRefreshing } = useRefreshTransition();

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign cancelled");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to cancel campaign"),
  });
  const pending = transition.isPending || isRefreshing;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Campaign actions">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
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
            <AlertDialogCancel disabled={pending}>
              Keep campaign
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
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
