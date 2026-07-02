"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
} from "@/features/campaigns/actions";
import {
  type CampaignStatus,
  getNextStatuses,
} from "@/features/campaigns/status";
import {
  adminFinalizeInvoiceAction,
  adminRetryCampaignInvoiceAction,
} from "@/features/invoices/actions";
import type { Campaign } from "@/generated/prisma/client";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency } from "@/lib/format";
import type { CampaignWithRelations } from "./types";

function useStatusTransition() {
  const { refresh, isRefreshing } = useRefreshTransition();
  const action = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign status updated");
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to update campaign status");
    },
  });
  return {
    execute: action.execute,
    isPending: action.isPending || isRefreshing,
  };
}

export function CancelCampaignButton({ campaign }: { campaign: Campaign }) {
  const router = useRouter();
  const { refresh, isRefreshing } = useRefreshTransition();
  const isDraft = campaign.status === "draft";

  const transition = useAction(adminTransitionCampaignStatusAction, {
    onSuccess: () => {
      toast.success("Campaign cancelled");
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to cancel campaign");
    },
  });

  const remove = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Draft campaign deleted");
      router.push("/admin/campaigns");
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to delete campaign");
    },
  });

  // Drafts are deleted; active campaigns are cancelled (with invoice/payout
  // unwind). Completed/cancelled campaigns expose neither action.
  const canCancel = getNextStatuses(campaign.status as CampaignStatus).includes(
    "cancelled",
  );
  if (!isDraft && !canCancel) return null;

  const isPending =
    transition.status === "executing" ||
    remove.status === "executing" ||
    isRefreshing;

  return (
    <ConfirmDialog
      title={isDraft ? "Delete this draft?" : "Cancel this campaign?"}
      description={
        isDraft
          ? "This draft campaign will be permanently deleted. This action cannot be undone."
          : "The brand invoice will be voided (or deleted if still a draft) and any pending creator payouts removed. A paid invoice must be refunded in Stripe first. This action cannot be undone."
      }
      confirmLabel={isDraft ? "Delete draft" : "Cancel campaign"}
      variant="destructive"
      onConfirm={() =>
        isDraft
          ? remove.execute({ id: campaign.id, brandId: campaign.brandId })
          : transition.execute({
              campaignId: campaign.id,
              newStatus: "cancelled",
            })
      }
      isPending={isPending}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
        >
          {isDraft ? "Delete draft" : "Cancel campaign"}
        </Button>
      }
    />
  );
}

export function FinalizeInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const { execute, status } = useAction(adminFinalizeInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice finalized and sent to brand");
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to finalize invoice");
    },
  });
  const isPending = status === "executing" || isRefreshing;

  return (
    <ConfirmDialog
      title="Finalize and send this invoice?"
      description="The draft invoice will be finalized on Stripe and emailed to the brand. This cannot be undone."
      confirmLabel="Finalize & send"
      onConfirm={() => execute({ invoiceId })}
      isPending={isPending}
      trigger={
        <Button type="button" size="sm" variant="outline">
          {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Finalize &amp; send invoice
        </Button>
      }
    />
  );
}

export function RetryInvoiceButton({ campaignId }: { campaignId: string }) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const { execute, status } = useAction(adminRetryCampaignInvoiceAction, {
    onSuccess: () => {
      toast.success("Invoice created on Stripe");
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to create invoice");
    },
  });
  const isPending = status === "executing" || isRefreshing;

  return (
    <ConfirmDialog
      title="Retry invoice creation?"
      description="This re-runs the Stripe invoice creation that activation attempted. If a draft invoice already exists on Stripe it will be reused, not duplicated."
      confirmLabel="Retry invoice creation"
      onConfirm={() => execute({ campaignId })}
      isPending={isPending}
      trigger={
        <Button type="button" size="sm" variant="outline">
          {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Retry invoice creation
        </Button>
      }
    />
  );
}

export function ActivateDialog({
  campaign,
  platformFeeAmount,
}: {
  campaign: CampaignWithRelations;
  platformFeeAmount: number;
}) {
  const { execute, isPending } = useStatusTransition();
  const lineItems = campaign.lineItems;
  const lineItemsTotal = lineItems.reduce((sum, li) => sum + li.amount, 0);
  const totalAmount = lineItemsTotal + platformFeeAmount;
  const hasLineItems = lineItems.length > 0;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button">Activate campaign</Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Activate Campaign</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            This will create a draft Stripe invoice for the brand and set up
            pending payouts for each creator. The invoice stays a draft until
            you finalize and send it. This action cannot be undone.
          </p>
          <Separator />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Brand
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.organization.name ?? "-"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Payment Terms
              </dt>
              <dd className="mt-0.5 font-medium">
                {campaign.brand?.paymentTerms ?? 30} days
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Invoice Total
              </dt>
              <dd className="mt-0.5 font-semibold font-mono">
                {hasLineItems
                  ? formatCurrency(totalAmount, campaign.currency)
                  : "-"}
              </dd>
            </div>
          </dl>
          {!hasLineItems && (
            <p className="text-destructive text-xs font-medium">
              This campaign needs at least one creator line item before it can
              be activated.
            </p>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              execute({ campaignId: campaign.id, newStatus: "active" })
            }
            disabled={isPending || !hasLineItems}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Activate
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
