"use client";

import { ArrowLeft, Check, Loader2, MoreVertical, Undo2 } from "lucide-react";
import Link from "next/link";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CampaignStatus } from "@/features/campaigns/status";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { DeliverablePublicationCell } from "@/features/deliverables/components/deliverable-publication-cell";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { canMarkPublished } from "@/features/deliverables/status";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActivityLog } from "./activity-log";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { SectionLabel } from "./section-label";
import { SettlementRail } from "./settlement-rail";
import { deriveSettlementStages } from "./settlement-stages";
import { TrackedLink } from "./tracked-link";
import type { ActivityEvent, SettlementRow } from "./types";

export function DeliverableDetail({
  row,
  currency,
  campaignStatus,
  locale,
  publication,
  events,
  invoiceHref,
  backHref,
}: {
  row: SettlementRow;
  currency: string;
  campaignStatus: CampaignStatus;
  locale: string;
  publication: {
    current: DeliverablePublication | null;
    channelId: string | null;
    channels: PublicationChannel[];
  };
  events: ActivityEvent[];
  invoiceHref: string | null;
  backHref: string;
}) {
  const [confirming, setConfirming] = useState<"approve" | "release" | null>(
    null,
  );
  const seenRef = useRef(new Map<string, ActivityEvent>());
  for (const event of events) seenRef.current.set(event.id, event);
  const [sessionEvents, setSessionEvents] = useState<ActivityEvent[]>([]);
  const timeline = [
    ...seenRef.current.values(),
    ...sessionEvents.filter((event) => !seenRef.current.has(event.id)),
  ];

  const approve = useAction(adminApproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Approved ${row.creatorName}'s deliverable`);
      setSessionEvents((prev) => [
        ...prev.filter((event) => event.id !== "approved"),
        { id: "approved", at: new Date(), label: "Deliverable approved" },
      ]);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverable"),
  });
  const unapprove = useAction(adminUnapproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Reverted ${row.creatorName}'s deliverable to pending`);
      setSessionEvents((prev) => [
        ...prev,
        {
          id: `approval-reverted-${prev.length}`,
          at: new Date(),
          label: "Approval reverted · back to pending",
        },
      ]);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to un-approve deliverable"),
  });
  const release = useAction(adminReleaseSinglePayoutAction, {
    onSuccess: () => toast.success(`Released payout to ${row.creatorName}`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const retry = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => toast.success("Self-billed invoice issued"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });
  const editBrief = useOptimisticAction(adminEditDeliverableBriefAction, {
    currentState: { brief: row.brief },
    updateFn: (_state, input) => ({ brief: input.description }),
    onSuccess: () => toast.success("Deliverable updated"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update deliverable"),
  });
  const optimisticStatus = deriveOptimisticStatus(
    row.deliverable?.status ?? null,
    { approving: approve.isPending, reverting: unapprove.isPending },
  );
  const optimisticRow: SettlementRow = {
    ...row,
    brief: editBrief.optimisticState.brief,
    deliverable:
      row.deliverable && optimisticStatus
        ? { ...row.deliverable, status: optimisticStatus }
        : row.deliverable,
  };
  const active = campaignStatus === "active";
  const approved = optimisticStatus === "approved";
  const released = Boolean(row.payout?.transferId);
  const canEdit = active && row.deliverable != null && !approved;
  const autoRelease = willAutoRelease(row);
  const amountLabel = formatCurrency(row.amountCents, currency);
  const approx =
    row.creatorCurrency.toUpperCase() !== currency.toUpperCase()
      ? row.payout?.transferAmount != null &&
        row.payout.transferCurrency != null
        ? formatCurrency(row.payout.transferAmount, row.payout.transferCurrency)
        : row.estimatedCents != null
          ? formatCurrency(row.estimatedCents, row.creatorCurrency)
          : null
      : null;
  const amountFragment = approx ? `${amountLabel} ≈ ${approx}` : amountLabel;

  const stages = deriveSettlementStages(optimisticRow, {
    active,
    releasing: release.isPending,
    amountFragment,
    invoiceHref,
  });

  const runApprove = () => {
    if (!row.deliverable) return;
    approve.execute({ deliverableId: row.deliverable.id });
  };

  const showApprove = active && row.deliverable != null && !approved;
  const showUndo = active && approved && !released;
  const showCaption = showApprove && autoRelease;

  return (
    <div className="container mx-auto max-w-4xl space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to campaign
      </Link>
      <EntityHeader
        name={optimisticRow.brief}
        status={released ? undefined : (optimisticStatus ?? undefined)}
        titleAction={
          canEdit &&
          row.deliverable && (
            <InlineEditPopover
              title="Edit deliverable"
              ariaLabel="Edit deliverable"
              value={optimisticRow.brief}
              multiline
              onSave={(description) => {
                if (row.deliverable)
                  editBrief.execute({
                    deliverableId: row.deliverable.id,
                    description,
                  });
              }}
            />
          )
        }
        fact={
          <Link
            href={`/admin/creators/${row.creatorOrganizationId}`}
            className="hover:text-foreground hover:underline"
          >
            {row.creatorName}
          </Link>
        }
        createdAt={
          row.createdAt ? formatDate(row.createdAt, { locale }) : undefined
        }
        actions={
          (showApprove || showUndo) && (
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1.5">
                {showApprove && (
                  <Button
                    size="sm"
                    disabled={approve.isPending}
                    onClick={() =>
                      autoRelease ? setConfirming("approve") : runApprove()
                    }
                  >
                    {approve.isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Check className="size-3.5" />
                    )}
                    Approve deliverable
                  </Button>
                )}
                {showUndo && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="More actions"
                        className="text-muted-foreground"
                        disabled={unapprove.isPending}
                      >
                        <MoreVertical className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          if (row.deliverable)
                            unapprove.execute({
                              deliverableId: row.deliverable.id,
                            });
                        }}
                      >
                        <Undo2 />
                        Undo approval
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              {showCaption && (
                <p className="text-xs text-warning">
                  Approving releases {amountLabel} immediately
                </p>
              )}
            </div>
          )
        }
      />

      {row.deliverable && (
        <section className="rounded-lg border p-4">
          <SectionLabel>Distribution</SectionLabel>
          <div className="mt-3">
            <DeliverablePublicationCell
              deliverableId={row.deliverable.id}
              creatorName={row.creatorName}
              publication={publication.current}
              channels={publication.channels}
              channelId={publication.channelId}
              interactive={canMarkPublished({ campaignStatus })}
            />
            <TrackedLink
              deliverableId={row.deliverable.id}
              creatorName={row.creatorName}
              link={row.trackedLink}
              clicks={row.clicks}
            />
          </div>
        </section>
      )}

      <section className="rounded-lg border p-4">
        <SectionLabel>Settlement</SectionLabel>
        <div className="mt-4">
          <SettlementRail
            stages={stages}
            amountLabel={amountLabel}
            releasing={release.isPending}
            retrying={retry.isPending}
            onRelease={() => setConfirming("release")}
            onRetry={() => {
              if (row.payout) retry.execute({ payoutId: row.payout.id });
            }}
          />
        </div>
      </section>

      <ActivityLog events={timeline} />

      {confirming === "approve" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={`Release ${row.creatorName}'s payout now?`}
          description={`The invoice is paid and ${row.creatorName} is on auto-payout, so approving transfers the payout immediately. This can't be undone once the transfer fires.`}
          confirmLabel="Approve & release"
          onConfirm={() => {
            runApprove();
            setConfirming(null);
          }}
          isPending={approve.isPending}
        />
      )}
      {confirming === "release" && row.payout && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={`Release ${row.creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${row.creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => {
            if (row.payout) release.execute({ payoutId: row.payout.id });
            setConfirming(null);
          }}
          isPending={release.isPending}
        />
      )}
    </div>
  );
}
