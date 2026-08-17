"use client";

import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { ClicksBadge } from "./clicks-badge";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { Pipeline } from "./pipeline";
import { statusPhrase, statusToneClass } from "./row-status";
import { SectionLabel } from "./section-label";
import { TrackedLink } from "./tracked-link";
import type { ActivityEvent, SettlementRow } from "./types";

export function DeliverableDetail({
  row,
  currency,
  campaignStatus,
  locale,
  publication,
  events,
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
  const phrase = statusPhrase(optimisticRow);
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

  const runApprove = () => {
    if (!row.deliverable) return;
    approve.execute({ deliverableId: row.deliverable.id });
  };

  return (
    <div className="container mx-auto max-w-4xl space-y-6">
      <EntityHeader
        name={optimisticRow.brief}
        status={optimisticStatus ?? undefined}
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
          approved
            ? active &&
              !released && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={unapprove.isPending}
                  onClick={() => {
                    if (row.deliverable)
                      unapprove.execute({ deliverableId: row.deliverable.id });
                  }}
                >
                  {unapprove.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : null}
                  Undo
                </Button>
              )
            : active &&
              row.deliverable && (
                <Button
                  variant="outline"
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
              )
        }
      />

      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className="rounded-lg border p-4">
          <SectionLabel>Payout</SectionLabel>
          <div className="mt-3 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-base font-semibold tabular-nums">
                {amountLabel}
                {approx && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    ≈ {approx}
                  </span>
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                {row.payoutMode === "auto" ? "Auto payout" : "Manual payout"}
              </span>
            </div>
            <Pipeline
              row={optimisticRow}
              campaignStatus={campaignStatus}
              releasing={release.isPending}
              eligible={row.eligible}
            />
            <p
              className={`text-xs leading-tight ${statusToneClass(phrase.tone)}`}
            >
              {phrase.label}
            </p>
            {row.payout?.transferUrl && (
              <CardLink href={row.payout.transferUrl}>Stripe transfer</CardLink>
            )}
            {row.payout?.selfBilledUrl && (
              <CardLink href={row.payout.selfBilledUrl}>
                {row.payout.selfBilledNumber
                  ? `Self-billed invoice ${row.payout.selfBilledNumber}`
                  : "Self-billed invoice"}
              </CardLink>
            )}
            {approved &&
              row.payout &&
              !released &&
              (row.eligible ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={release.isPending}
                  onClick={() => setConfirming("release")}
                >
                  {release.isPending ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : null}
                  Release {amountLabel}
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled
                      >
                        Release {amountLabel}
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{phrase.label}</TooltipContent>
                </Tooltip>
              ))}
            {row.payout?.selfBilling === "failed" && row.payout.transferId && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={retry.isPending}
                onClick={() => {
                  if (row.payout) retry.execute({ payoutId: row.payout.id });
                }}
              >
                {retry.isPending ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : null}
                Retry invoice
              </Button>
            )}
          </div>
        </section>

        {row.deliverable && (
          <section className="rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>Short link</SectionLabel>
              {row.clicks.tracked && <ClicksBadge clicks={row.clicks} />}
            </div>
            <div className="mt-3">
              <TrackedLink
                deliverableId={row.deliverable.id}
                creatorName={row.creatorName}
                link={row.trackedLink}
              />
            </div>
          </section>
        )}

        {row.deliverable && (
          <section className="rounded-lg border p-4">
            <SectionLabel>Publication</SectionLabel>
            <div className="mt-3">
              <DeliverablePublicationCell
                deliverableId={row.deliverable.id}
                creatorName={row.creatorName}
                publication={publication.current}
                channels={publication.channels}
                channelId={publication.channelId}
                interactive={canMarkPublished({ campaignStatus })}
              />
            </div>
          </section>
        )}
      </div>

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

function CardLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </a>
  );
}
