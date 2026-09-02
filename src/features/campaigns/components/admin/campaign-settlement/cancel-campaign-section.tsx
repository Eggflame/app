"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions";

export function CancelCampaignSection({ campaignId }: { campaignId: string }) {
  const { execute, isPending } = useAction(
    adminTransitionCampaignStatusAction,
    {
      onSuccess: () => toast.success("Campaign cancelled"),
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to cancel campaign"),
    },
  );

  return (
    <SectionShell
      title="Cancel this campaign"
      description="Stops the campaign and unwinds everything that has not settled yet."
      action={
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" className="px-4" disabled={isPending}>
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Cancel campaign
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-destructive/10 text-destructive">
                <AlertTriangle />
              </AlertDialogMedia>
              <AlertDialogTitle>Cancel this campaign?</AlertDialogTitle>
              <AlertDialogDescription>
                The brand invoice will be voided and any pending creator payouts
                removed. A paid invoice must be refunded in Stripe first. This
                action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep campaign</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => execute({ campaignId, newStatus: "cancelled" })}
              >
                Cancel campaign
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    >
      <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
        <li>The brand invoice is voided in Stripe</li>
        <li>Pending creator payouts are removed</li>
        <li>Released payouts and their self-billed invoices stay on record</li>
      </ul>
    </SectionShell>
  );
}
