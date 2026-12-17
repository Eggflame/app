"use client";

import { useAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { LockIcon, MoreIcon, SpinnerIcon, UndoIcon } from "@/components/icons";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EntityHeader } from "@/components/shared/entity-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { TextLink } from "@/components/shared/text-link";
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
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { canMarkPublished } from "@/features/deliverables/status";
import type { DailyClicks } from "@/features/deliverables/tracked-link-daily-clicks";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { whenSucceeded } from "@/lib/when-succeeded";
import { ActivityLog } from "./activity-log";
import { DeliverableBrief } from "./deliverable-brief";
import {
  deriveDeliverableNextAction,
  deriveLockNotice,
} from "./derive-deliverable-next-action";
import {
  deriveHeaderStatus,
  deriveOptimisticStatus,
  willAutoRelease,
} from "./derive-row-action";
import { PublicationRow } from "./publication-row";
import { SectionLabel } from "./section-label";
import { SettlementRail } from "./settlement-rail";
import {
  deriveRailAmount,
  deriveSettlementStages,
  type StageDates,
} from "./settlement-stages";
import { TrackedLink } from "./tracked-link";
import type { ActivityEvent, SettlementRow } from "./types";

export function DeliverableDetail({
  deliverableId,
  campaignId,
  title,
  description,
  deadline,
  publishedUrl,
  row,
  transferAttempted,
  releaseClaimed,
  currency,
  campaignStatus,
  cancelledAt,
  archivedAt,
  locked,
  brandName,
  locale,
  publication,
  events,
  invoiceHref,
  dailyClicks,
  dates,
}: {
  deliverableId: string;
  campaignId: string;
  title: string;
  description: string;
  deadline: Date | null;
  publishedUrl: string | null;
  row: SettlementRow;
  transferAttempted: boolean;
  releaseClaimed: boolean;
  currency: string;
  campaignStatus: CampaignStatus;
  cancelledAt: Date | null;
  archivedAt: Date | null;
  locked: boolean;
  brandName: string;
  locale: string;
  publication: {
    current: DeliverablePublication | null;
    channelId: string | null;
    channels: PublicationChannel[];
  };
  events: ActivityEvent[];
  invoiceHref: string | null;
  dailyClicks: DailyClicks[] | null;
  dates: StageDates;
}) {
  const [confirming, setConfirming] = useState<"approve" | "release" | null>(
    null,
  );
  const seenRef = useRef(new Map<string, ActivityEvent>());
  if (!events.some((event) => event.id === "link-minted")) {
    seenRef.current.delete("link-minted");
  }
  for (const event of events) seenRef.current.set(event.id, event);
  const [sessionEvents, setSessionEvents] = useState<ActivityEvent[]>([]);
  const timeline = [
    ...seenRef.current.values(),
    ...sessionEvents.filter((event) => !seenRef.current.has(event.id)),
  ];

  const approve = useAction(adminApproveDeliverableAction, {
    onSuccess: () => {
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
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const retry = useAction(adminRetrySelfBilledInvoiceAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });

  const optimisticStatus = deriveOptimisticStatus(
    row.deliverable?.status ?? null,
    { approving: approve.isPending, reverting: unapprove.isPending },
  );
  const optimisticRow: SettlementRow = {
    ...row,
    deliverable:
      row.deliverable && optimisticStatus
        ? { ...row.deliverable, status: optimisticStatus }
        : row.deliverable,
  };
  const active = campaignStatus === "active";
  const approved = optimisticStatus === "approved";
  const released = Boolean(row.payout?.transferId);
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

  const stages = deriveSettlementStages(optimisticRow, {
    active,
    releasing: release.isPending,
    amountLabel,
    estimate: approx ? `≈ ${approx}` : null,
    invoiceHref,
    dates,
    locale,
  });
  const railAmount = deriveRailAmount(row);
  const lockNotice = deriveLockNotice({
    campaignStatus,
    cancelledAt,
    archivedAt,
    locale,
  });
  const next = deriveDeliverableNextAction(optimisticRow, {
    campaignStatus,
    locked,
    brandName,
    amountLabel,
  });

  const runApprove = () =>
    whenSucceeded(approve.executeAsync({ deliverableId }), () =>
      toast.success(`Approved ${row.creatorName}'s deliverable`),
    );
  const showUndo =
    active &&
    !locked &&
    approved &&
    !released &&
    !transferAttempted &&
    !releaseClaimed;

  const cta =
    next.cta === "approve" ? (
      <Button
        className="w-full"
        disabled={approve.isPending}
        onClick={() => (autoRelease ? setConfirming("approve") : runApprove())}
      >
        {approve.isPending && <SpinnerIcon className="size-4 animate-spin" />}
        Approve deliverable
      </Button>
    ) : next.cta === "release" ? (
      <Button
        className="w-full"
        disabled={release.isPending}
        onClick={() => setConfirming("release")}
      >
        {release.isPending && <SpinnerIcon className="size-4 animate-spin" />}
        Release {amountLabel}
      </Button>
    ) : next.cta === "retry" ? (
      <Button
        variant="outline"
        className="w-full border-destructive-border text-destructive hover:bg-destructive-tint hover:text-destructive"
        disabled={retry.isPending}
        onClick={() => {
          if (row.payout)
            void whenSucceeded(
              retry.executeAsync({ payoutId: row.payout.id }),
              () => toast.success("Self-billed invoice issued"),
            );
        }}
      >
        {retry.isPending && <SpinnerIcon className="size-4 animate-spin" />}
        Retry invoice
      </Button>
    ) : undefined;

  const stepSlot = (cta || next.description) && (
    <div
      className={cn(
        "flex flex-col gap-2.5",
        cta &&
          "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:flex-col-reverse max-md:border-t max-md:bg-background max-md:p-4 max-md:pb-[calc(1rem+env(safe-area-inset-bottom))]",
      )}
    >
      {cta}
      {next.description && (
        <p
          className={cn(
            "text-xs leading-snug text-muted-foreground",
            cta && "max-md:text-sm",
          )}
        >
          {next.description}
        </p>
      )}
    </div>
  );

  return (
    <div className={cn("container mx-auto space-y-6", cta && "max-md:pb-32")}>
      <EntityHeader
        name={title}
        status={
          released
            ? undefined
            : deriveHeaderStatus(optimisticStatus, row.campaignCancelled)
        }
        fact={
          <TextLink
            href={`/admin/creators/${row.creatorOrganizationId}`}
            className="hover:text-foreground"
          >
            {row.creatorName}
          </TextLink>
        }
        createdAt={
          row.createdAt ? formatDate(row.createdAt, { locale }) : undefined
        }
        titleAction={
          archivedAt && <StatusBadge status="archived" kind="campaign" />
        }
        actions={
          showUndo && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="More actions"
                  className="text-muted-foreground"
                  disabled={unapprove.isPending}
                >
                  <MoreIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() =>
                    whenSucceeded(
                      unapprove.executeAsync({ deliverableId }),
                      () =>
                        toast.success(
                          `Reverted ${row.creatorName}'s deliverable to pending`,
                        ),
                    )
                  }
                >
                  <UndoIcon />
                  Undo approval
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      {lockNotice && (
        <div className="flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          <LockIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <p className="min-w-0 flex-1">{lockNotice}</p>
          <TextLink
            href={`/admin/campaigns/${campaignId}`}
            className="shrink-0 font-medium"
          >
            Open campaign
          </TextLink>
        </div>
      )}

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <div className="contents lg:block lg:min-w-0 lg:space-y-8">
          <div className="order-2 min-w-0">
            <DeliverableBrief
              deliverableId={deliverableId}
              description={description}
              deadline={deadline}
              publishedUrl={publishedUrl}
              status={optimisticStatus}
              locale={locale}
              readOnly={locked}
            />
          </div>

          <section className="order-3 min-w-0">
            <SectionLabel>Distribution</SectionLabel>
            <div className="mt-3 space-y-5">
              <TrackedLink
                deliverableId={deliverableId}
                creatorName={row.creatorName}
                link={row.trackedLink}
                clicks={row.clicks}
                dailyClicks={dailyClicks}
                locale={locale}
                readOnly={locked}
              />
              <div className="max-w-[35rem]">
                <PublicationRow
                  deliverableId={deliverableId}
                  creatorName={row.creatorName}
                  publication={publication.current}
                  channels={publication.channels}
                  channelId={publication.channelId}
                  interactive={!locked && canMarkPublished({ campaignStatus })}
                />
              </div>
            </div>
          </section>

          <div className="order-5 min-w-0">
            <ActivityLog events={timeline} />
          </div>
        </div>

        <div className="contents lg:sticky lg:top-20 lg:block">
          <div className="order-1 lg:mb-6">
            <p
              className={cn(
                "stat",
                railAmount.struck && "text-muted-foreground line-through",
              )}
            >
              {amountLabel}
            </p>
            {railAmount.caption && (
              <p
                className={cn(
                  "mt-1 text-small",
                  railAmount.tone === "destructive"
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {railAmount.caption}
              </p>
            )}
          </div>
          <section className="order-4">
            <SectionLabel className="mb-3 lg:hidden">Payout</SectionLabel>
            <SettlementRail
              stages={stages}
              slots={next.step ? { [next.step]: stepSlot } : undefined}
            />
          </section>
        </div>
      </div>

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
            void runApprove();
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
            if (row.payout)
              void whenSucceeded(
                release.executeAsync({ payoutId: row.payout.id }),
                () => toast.success(`Released payout to ${row.creatorName}`),
              );
            setConfirming(null);
          }}
          isPending={release.isPending}
        />
      )}
    </div>
  );
}
