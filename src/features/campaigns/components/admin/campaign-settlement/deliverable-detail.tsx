"use client";

import { Check, Loader2, MoreVertical, Undo2 } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import { DailyClicksChart } from "@/features/deliverables/components/daily-clicks-chart";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { canMarkPublished } from "@/features/deliverables/status";
import type { DailyClicks } from "@/features/deliverables/tracked-link-daily-clicks";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActivityLog } from "./activity-log";
import { DeliverableBrief } from "./deliverable-brief";
import { deriveDeliverableNextAction } from "./derive-deliverable-next-action";
import {
  deriveHeaderStatus,
  deriveOptimisticStatus,
  willAutoRelease,
} from "./derive-row-action";
import { PublicationRow } from "./publication-row";
import { RailFact, RailFacts } from "./rail-card";
import { SectionLabel } from "./section-label";
import { SettlementRail } from "./settlement-rail";
import { deriveSettlementStages } from "./settlement-stages";
import { TrackedLink } from "./tracked-link";
import type { ActivityEvent, SettlementRow } from "./types";

export function DeliverableDetail({
  deliverableId,
  title,
  description,
  row,
  currency,
  campaignStatus,
  locked,
  brandName,
  locale,
  publication,
  events,
  invoiceHref,
  dailyClicks,
}: {
  deliverableId: string;
  title: string;
  description: string;
  row: SettlementRow;
  currency: string;
  campaignStatus: CampaignStatus;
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
  const amountFragment = approx ? `${amountLabel} ≈ ${approx}` : amountLabel;

  const stages = deriveSettlementStages(optimisticRow, {
    active,
    releasing: release.isPending,
    amountFragment,
    invoiceHref,
  });
  const next = deriveDeliverableNextAction(optimisticRow, {
    campaignStatus,
    locked,
    brandName,
    amountLabel,
  });

  const runApprove = () => approve.execute({ deliverableId });
  const showUndo = active && !locked && approved && !released;

  const cta =
    next.cta === "approve" ? (
      <Button
        className="w-full"
        disabled={approve.isPending}
        onClick={() => (autoRelease ? setConfirming("approve") : runApprove())}
      >
        {approve.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Check className="size-3.5" />
        )}
        Approve deliverable
      </Button>
    ) : next.cta === "release" ? (
      <Button
        className="w-full"
        disabled={release.isPending}
        onClick={() => setConfirming("release")}
      >
        {release.isPending && <Loader2 className="size-4 animate-spin" />}
        Release {amountLabel}
      </Button>
    ) : next.cta === "retry" ? (
      <Button
        variant="outline"
        className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={retry.isPending}
        onClick={() => {
          if (row.payout) retry.execute({ payoutId: row.payout.id });
        }}
      >
        {retry.isPending && <Loader2 className="size-4 animate-spin" />}
        Retry invoice
      </Button>
    ) : undefined;

  const ctaSlot = cta && (
    <>
      {cta}
      {next.description && (
        <p className="text-xs leading-snug text-muted-foreground">
          {next.description}
        </p>
      )}
    </>
  );
  const slotStage =
    next.cta === "approve"
      ? "approved"
      : next.cta === "release"
        ? "released"
        : next.cta === "retry"
          ? "selfBilled"
          : null;

  return (
    <div className="container mx-auto space-y-6">
      <EntityHeader
        name={title}
        status={
          released
            ? undefined
            : deriveHeaderStatus(optimisticStatus, row.campaignCancelled)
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
                  <MoreVertical className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => unapprove.execute({ deliverableId })}
                >
                  <Undo2 />
                  Undo approval
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <aside className="order-first lg:sticky lg:top-20 lg:order-last">
          <SettlementRail
            stages={stages}
            slots={slotStage ? { [slotStage]: ctaSlot } : undefined}
          />
          {!cta && locked && (
            <p className="mt-3 text-sm font-medium">{next.title}</p>
          )}
          {!cta && next.description && (
            <p
              className={`text-xs text-muted-foreground ${locked ? "mt-1" : "mt-3"}`}
            >
              {next.description}
            </p>
          )}
          <div className="mt-5 border-t pt-3.5">
            <RailFacts>
              <RailFact label="Amount">{amountLabel}</RailFact>
              {approx && (
                <RailFact label={`In ${row.creatorCurrency.toUpperCase()}`}>
                  <span className="text-muted-foreground">≈ {approx}</span>
                </RailFact>
              )}
              <RailFact label="Payout">
                {row.payoutMode === "auto"
                  ? "Auto on release"
                  : "Manual release"}
              </RailFact>
            </RailFacts>
          </div>
        </aside>

        <div className="min-w-0 space-y-8">
          <DeliverableBrief
            deliverableId={deliverableId}
            description={description}
            readOnly={locked}
          />

          <section>
            <SectionLabel>Distribution</SectionLabel>
            <div className="mt-3 space-y-5 *:max-w-[35rem]">
              <TrackedLink
                deliverableId={deliverableId}
                creatorName={row.creatorName}
                link={row.trackedLink}
                clicks={row.clicks}
                readOnly={locked}
              />
              {dailyClicks && (
                <DailyClicksChart days={dailyClicks} locale={locale} />
              )}
              <PublicationRow
                deliverableId={deliverableId}
                creatorName={row.creatorName}
                publication={publication.current}
                channels={publication.channels}
                channelId={publication.channelId}
                interactive={!locked && canMarkPublished({ campaignStatus })}
              />
            </div>
          </section>

          <ActivityLog events={timeline} />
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
