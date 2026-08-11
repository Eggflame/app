"use client";

import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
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
import { formatCurrency } from "@/lib/format";
import { ActivityLog } from "./activity-log";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { InlineEditPopover } from "./inline-edit-popover";
import { Pipeline } from "./pipeline";
import { statusPhrase, statusToneClass } from "./row-status";
import { SectionLabel } from "./section-label";
import { TrackedLink } from "./tracked-link";
import type { ActivityEvent, SettlementRow } from "./types";

export function DeliverableDetail({
  row,
  currency,
  campaignId,
  campaignName,
  campaignStatus,
  publication,
  clicks,
  events,
}: {
  row: SettlementRow;
  currency: string;
  campaignId: string;
  campaignName: string;
  campaignStatus: CampaignStatus;
  publication: {
    current: DeliverablePublication | null;
    channelId: string | null;
    channels: PublicationChannel[];
  };
  clicks: { total: number; filtered: number } | null;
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
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-1 text-xl font-semibold">
            <span className="truncate">{optimisticRow.brief}</span>
            {canEdit && row.deliverable && (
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
            )}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <Link
              href={`/admin/creators/${row.creatorOrganizationId}`}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {row.creatorName}
            </Link>
            <span>·</span>
            <Link
              href={`/admin/campaigns/${campaignId}`}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {campaignName}
            </Link>
            <span>·</span>
            <span className="font-mono text-xs">
              {amountLabel}
              {approx ? ` · ≈ ${approx}` : ""}
            </span>
            <span>·</span>
            <span>
              {row.payoutMode === "auto" ? "Auto payout" : "Manual payout"}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {approved ? (
            <span className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-3 py-1 text-xs text-success">
                <Check className="size-3.5" />
                Approved
              </span>
              {active && !released && (
                <button
                  type="button"
                  disabled={unapprove.isPending}
                  onClick={() => {
                    if (row.deliverable)
                      unapprove.execute({ deliverableId: row.deliverable.id });
                  }}
                  className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Undo
                </button>
              )}
            </span>
          ) : (
            active &&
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
          )}
        </div>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className="rounded-lg border p-4">
          <SectionLabel>Payout</SectionLabel>
          <div className="mt-3 space-y-3">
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
            {row.eligible && row.payout && (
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
            )}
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
            <SectionLabel>Short link</SectionLabel>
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

      <section>
        <SectionLabel>Link performance</SectionLabel>
        {row.trackedLink ? (
          clicks && clicks.total > 0 ? (
            <p className="mt-2 text-sm">
              {clicks.total} click{clicks.total === 1 ? "" : "s"}
              {clicks.filtered > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  · {clicks.filtered} filtered as bots
                </span>
              )}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">No clicks yet.</p>
          )
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            No clicks yet, the short link hasn't been minted.
          </p>
        )}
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
