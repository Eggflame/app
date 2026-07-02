"use client";

import { Check, ClipboardCheck, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import {
  adminApproveDeliverableAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { DeliverableStatus } from "@/features/deliverables/status";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency } from "@/lib/format";
import { EmptyCard } from "./empty-card";
import { SectionLabel } from "./section-label";

export function DeliverablesSection({
  rows,
  campaignCurrency,
  invoicePaid,
  campaignActive,
}: {
  rows: LineItemPreviewRow[];
  campaignCurrency: string;
  invoicePaid: boolean;
  campaignActive: boolean;
}) {
  const withDeliverable = rows.filter((r) => r.deliverable);
  const total = withDeliverable.length;
  const approvedCount = withDeliverable.filter(
    (r) => r.deliverable?.status === DeliverableStatus.approved,
  ).length;

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Deliverables</SectionLabel>
        <span className="text-xs text-muted-foreground tabular-nums">
          {approvedCount} of {total} approved
        </span>
      </div>

      {total === 0 ? (
        <EmptyCard
          icon={ClipboardCheck}
          title="No deliverables yet"
          hint="One is created for each creator when the campaign is activated."
        />
      ) : (
        <ul className="mt-3 divide-y rounded-xl border">
          {withDeliverable.map((row) => (
            <DeliverableRow
              key={row.id}
              row={row}
              campaignCurrency={campaignCurrency}
              invoicePaid={invoicePaid}
              campaignActive={campaignActive}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function DeliverableRow({
  row,
  campaignCurrency,
  invoicePaid,
  campaignActive,
}: {
  row: LineItemPreviewRow;
  campaignCurrency: string;
  invoicePaid: boolean;
  campaignActive: boolean;
}) {
  const deliverable = row.deliverable;
  if (!deliverable) return null;
  const approved = deliverable.status === DeliverableStatus.approved;
  const handle = row.creator.primaryChannel?.handle;
  const amountFormatted = formatCurrency(row.amountCents, campaignCurrency);

  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{row.description}</p>
        <p className="truncate text-xs text-muted-foreground">
          {row.creator.name}
          {handle ? ` · ${handle}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden font-mono text-sm tabular-nums text-muted-foreground sm:inline">
          {amountFormatted}
        </span>
        {approved ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Check className="size-3.5 text-success" />
            Approved
          </span>
        ) : campaignActive ? null : (
          <span className="text-xs text-muted-foreground">Pending</span>
        )}
        {campaignActive &&
          (approved ? (
            <UndoApproveButton
              deliverableId={deliverable.id}
              creatorName={row.creator.name}
            />
          ) : (
            <ApproveButton
              deliverableId={deliverable.id}
              creatorName={row.creator.name}
              amountFormatted={amountFormatted}
              willReleaseNow={row.payoutMode === "auto" && invoicePaid}
            />
          ))}
      </div>
    </li>
  );
}

function ApproveButton({
  deliverableId,
  creatorName,
  amountFormatted,
  willReleaseNow,
}: {
  deliverableId: string;
  creatorName: string;
  amountFormatted: string;
  willReleaseNow: boolean;
}) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const { execute, isPending } = useAction(adminApproveDeliverableAction, {
    onSuccess: () => {
      toast.success(
        willReleaseNow
          ? `Approved — released ${amountFormatted} to ${creatorName}`
          : `Approved ${creatorName}'s deliverable`,
      );
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to approve deliverable");
    },
  });

  return (
    <ConfirmDialog
      title={
        willReleaseNow
          ? `Release ${creatorName}'s payout now?`
          : `Sign off ${creatorName}'s deliverable?`
      }
      description={
        willReleaseNow
          ? `The invoice is paid and ${creatorName} is on auto-payout, so approving transfers ${amountFormatted} immediately. This can't be undone once the transfer fires.`
          : "You can undo this until the payout transfer fires."
      }
      confirmLabel={willReleaseNow ? "Approve & release" : "Approve"}
      onConfirm={() => execute({ deliverableId })}
      isPending={isPending || isRefreshing}
      trigger={
        <Button type="button" size="sm" variant="outline">
          Approve
        </Button>
      }
    />
  );
}

function UndoApproveButton({
  deliverableId,
  creatorName,
}: {
  deliverableId: string;
  creatorName: string;
}) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const { execute, isPending } = useAction(adminUnapproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Reverted ${creatorName}'s deliverable to pending`);
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to un-approve deliverable");
    },
  });

  return (
    <button
      type="button"
      onClick={() => execute({ deliverableId })}
      disabled={isPending || isRefreshing}
      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-60"
    >
      {isPending || isRefreshing ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        "Undo"
      )}
    </button>
  );
}
