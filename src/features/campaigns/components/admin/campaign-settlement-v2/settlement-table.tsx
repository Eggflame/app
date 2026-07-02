"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Loader2,
  Pencil,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SectionLabel } from "../campaign-settlement/section-label";
import {
  CAMPAIGN_CURRENCY,
  convertedCents,
  FX_RATES,
  isEligible,
  lineTotal,
  payoutLabel,
  type V2Creator,
  type V2State,
} from "./state";

interface SettlementTableProps {
  state: V2State;
  releasingIds: string[];
  flashIds: string[];
  onApprove: (creatorIds: string[]) => void;
  onUnapprove: (creatorId: string) => void;
  onRelease: (creatorIds: string[]) => void;
  onRetrySelfBilled: (creatorId: string) => void;
  onEditBrief: (creatorId: string, brief: string) => void;
}

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

const rowVariants = {
  hidden: { opacity: 0, y: 4 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: "easeOut" as const },
  },
};

export function SettlementTable(props: SettlementTableProps) {
  const { state } = props;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const interactive = state.status === "active" || state.status === "completed";
  const selectedCreators = state.creators.filter((c) => selected.has(c.id));
  const approvable = selectedCreators.filter((c) => !c.approved);
  const releasable = selectedCreators.filter((c) => isEligible(state, c));
  const releasableSum = releasable.reduce((sum, c) => sum + c.amount, 0);
  const allSelected =
    state.creators.length > 0 && selected.size === state.creators.length;

  const toggle = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(state.creators.map((c) => c.id)) : new Set());
  };
  const clearSelection = () => setSelected(new Set());

  return (
    <section className={cn(state.status === "cancelled" && "opacity-70")}>
      <div className="flex items-center justify-between gap-3">
        <SectionLabel>Settlement</SectionLabel>
        <span className="text-xs tabular-nums text-muted-foreground">
          {state.creators.length} line item
          {state.creators.length === 1 ? "" : "s"} ·{" "}
          {formatCurrency(lineTotal(state), CAMPAIGN_CURRENCY)}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-lg border">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <Checkbox
            checked={allSelected}
            onCheckedChange={(value) => toggleAll(value === true)}
            disabled={!interactive}
            aria-label="Select all line items"
            className="shrink-0"
          />
          <span className="w-40">CREATOR</span>
          <span className="min-w-0 flex-1">DELIVERABLE</span>
          <span className="w-56">
            <span className="sr-only">Progress</span>
          </span>
          <span className="w-28 text-right">PAYOUT</span>
          <span className="w-24">
            <span className="sr-only">Actions</span>
          </span>
          <span className="w-7" />
        </div>

        <motion.ul
          className="divide-y"
          variants={listVariants}
          initial="hidden"
          animate="show"
        >
          {state.creators.map((creator) => (
            <CreatorRow
              key={creator.id}
              {...props}
              creator={creator}
              interactive={interactive}
              checked={selected.has(creator.id)}
              onCheck={(checked) => toggle(creator.id, checked)}
              expanded={expandedId === creator.id}
              onToggleExpand={() =>
                setExpandedId((prev) =>
                  prev === creator.id ? null : creator.id,
                )
              }
            />
          ))}
        </motion.ul>
      </div>

      <ActionBar
        open={selected.size > 0}
        onOpenChange={(open) => {
          if (!open) clearSelection();
        }}
      >
        <ActionBarSelection>
          {selected.size} selected
          <ActionBarSeparator />
          <ActionBarClose aria-label="Clear selection">
            <X />
          </ActionBarClose>
        </ActionBarSelection>
        <ActionBarGroup>
          {approvable.length > 0 && (
            <ActionBarItem
              onSelect={() => {
                props.onApprove(approvable.map((c) => c.id));
                clearSelection();
              }}
            >
              Approve {approvable.length} deliverable
              {approvable.length === 1 ? "" : "s"}
            </ActionBarItem>
          )}
          {releasable.length > 0 && (
            <ActionBarItem
              variant="default"
              onSelect={() => {
                props.onRelease(releasable.map((c) => c.id));
                clearSelection();
              }}
            >
              Release {releasable.length} payout
              {releasable.length === 1 ? "" : "s"} ·{" "}
              {formatCurrency(releasableSum, CAMPAIGN_CURRENCY)}
            </ActionBarItem>
          )}
        </ActionBarGroup>
      </ActionBar>
    </section>
  );
}

function CreatorRow({
  state,
  creator,
  interactive,
  checked,
  onCheck,
  expanded,
  onToggleExpand,
  releasingIds,
  flashIds,
  onApprove,
  onUnapprove,
  onRelease,
  onRetrySelfBilled,
  onEditBrief,
}: SettlementTableProps & {
  creator: V2Creator;
  interactive: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const releasing = releasingIds.includes(creator.id);
  const flash = flashIds.includes(creator.id);
  const eligible = isEligible(state, creator);
  const active = state.status === "active";
  const canEditBrief = active && !creator.approved;

  return (
    <motion.li variants={rowVariants} className="relative overflow-hidden">
      <AnimatePresence>
        {flash && (
          <motion.div
            className="pointer-events-none absolute inset-0 bg-success/15"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>

      <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onCheck(value === true)}
          disabled={!interactive}
          aria-label={`Select ${creator.name}`}
          className="shrink-0"
        />
        <div className="w-40 min-w-0">
          <p className="truncate text-sm font-medium">{creator.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {creator.handle}
          </p>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <p className="truncate text-sm">{creator.brief}</p>
          {canEditBrief && (
            <EditBriefPopover creator={creator} onEditBrief={onEditBrief} />
          )}
        </div>
        <div className="flex w-56 justify-center">
          <Pipeline state={state} creator={creator} releasing={releasing} />
        </div>
        <p className="w-28 text-right font-mono text-sm tabular-nums">
          {formatCurrency(creator.amount, CAMPAIGN_CURRENCY)}
        </p>
        <div className="flex w-24 justify-end">
          <RowAction
            state={state}
            creator={creator}
            active={active}
            eligible={eligible}
            releasing={releasing}
            onApprove={onApprove}
            onUnapprove={onUnapprove}
            onRelease={onRelease}
            onRetrySelfBilled={onRetrySelfBilled}
          />
        </div>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${creator.name}`}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <ExpandedDetails creator={creator} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

type StageState = "done" | "current" | "pending" | "error" | "loading";

function Pipeline({
  state,
  creator,
  releasing,
}: {
  state: V2State;
  creator: V2Creator;
  releasing: boolean;
}) {
  const campaignActive = state.status === "active";
  const cancelled = state.status === "cancelled";
  const paid = state.invoice === "paid";

  const approveStage: StageState = creator.approved
    ? "done"
    : campaignActive
      ? "current"
      : "pending";
  const releaseStage: StageState = releasing
    ? "loading"
    : creator.released
      ? "done"
      : isEligible(state, creator)
        ? "current"
        : "pending";
  const selfBillStage: StageState =
    creator.selfBilled === "issued"
      ? "done"
      : creator.selfBilled === "failed"
        ? "error"
        : "pending";

  return (
    <div className="relative flex">
      <span className="absolute inset-x-7 top-[9px] flex h-px" aria-hidden>
        <RailSegment done={creator.approved} />
        <RailSegment done={creator.released} />
      </span>
      <Stage
        state={approveStage}
        label="Approved"
        tip={
          creator.approved
            ? "Deliverable approved"
            : campaignActive
              ? "Awaiting sign-off"
              : "Not approved"
        }
      />
      <Stage
        state={releaseStage}
        label="Released"
        tip={
          creator.released
            ? "Payout released"
            : releasing
              ? "Transferring…"
              : cancelled
                ? "Payout removed when the campaign was cancelled"
                : !creator.approved
                  ? "Releases after the deliverable is approved"
                  : paid
                    ? "Ready to release"
                    : "Releases once the brand invoice is paid"
        }
      />
      <Stage
        state={selfBillStage}
        label="Self-billed"
        tip={
          creator.selfBilled === "issued"
            ? "Self-billed invoice issued"
            : creator.selfBilled === "failed"
              ? "Self-billed invoice failed. Retry to reissue it."
              : "Issues automatically after release"
        }
      />
    </div>
  );
}

function RailSegment({ done }: { done: boolean }) {
  return (
    <span className="relative h-full flex-1 overflow-hidden bg-border">
      <motion.span
        className="absolute inset-0 origin-left bg-success/70"
        initial={false}
        animate={{ scaleX: done ? 1 : 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      />
    </span>
  );
}

function Stage({
  state,
  label,
  tip,
}: {
  state: StageState;
  label: string;
  tip: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${tip}`}
          className="relative z-10 flex w-14 cursor-default flex-col items-center gap-1 outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="rounded-full bg-background">
            <span
              className={cn(
                "flex size-[18px] items-center justify-center rounded-full ring-1 transition-colors duration-300",
                state === "done" &&
                  "bg-success/15 text-success ring-success/40",
                (state === "current" || state === "loading") &&
                  "bg-primary/10 text-primary ring-primary/40",
                state === "pending" && "text-muted-foreground/50 ring-border",
                state === "error" &&
                  "bg-destructive/15 text-destructive ring-destructive/50",
              )}
            >
              {state === "done" ? (
                <DrawnCheck />
              ) : state === "loading" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : state === "error" ? (
                <AlertTriangle className="size-2.5" />
              ) : (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    state === "current" ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </span>
          </span>
          <span
            className={cn(
              "text-[10px] leading-none",
              state === "error" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {label}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function DrawnCheck() {
  return (
    <svg
      viewBox="0 0 12 12"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M2 6.5L4.8 9L10 3.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      />
    </svg>
  );
}

function RowAction({
  state,
  creator,
  active,
  eligible,
  releasing,
  onApprove,
  onUnapprove,
  onRelease,
  onRetrySelfBilled,
}: {
  state: V2State;
  creator: V2Creator;
  active: boolean;
  eligible: boolean;
  releasing: boolean;
  onApprove: (ids: string[]) => void;
  onUnapprove: (id: string) => void;
  onRelease: (ids: string[]) => void;
  onRetrySelfBilled: (id: string) => void;
}) {
  if (releasing) return null;
  if (creator.selfBilled === "failed") {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => onRetrySelfBilled(creator.id)}
      >
        <RotateCcw className="size-3.5" />
        Retry
      </Button>
    );
  }
  if (!active) return null;
  if (!creator.approved) {
    const willReleaseNow =
      creator.payoutMode === "auto" && state.invoice === "paid";
    return (
      <ConfirmDialog
        title={
          willReleaseNow
            ? `Release ${creator.name}'s payout now?`
            : `Sign off ${creator.name}'s deliverable?`
        }
        description={
          willReleaseNow
            ? `The invoice is paid and ${creator.name} is on auto-payout, so approving transfers ${payoutLabel(creator)} immediately. This can't be undone once the transfer fires.`
            : "You can undo this until the payout transfer fires."
        }
        confirmLabel={willReleaseNow ? "Approve & release" : "Approve"}
        onConfirm={() => onApprove([creator.id])}
        trigger={
          <Button size="sm" variant="ghost">
            <Check className="size-3.5" />
            Approve
          </Button>
        }
      />
    );
  }
  if (eligible) {
    return (
      <ConfirmDialog
        title={`Release ${creator.name}'s payout?`}
        description={`This transfers ${payoutLabel(creator)} to ${creator.name} via Stripe. This action cannot be undone.`}
        confirmLabel="Release now"
        onConfirm={() => onRelease([creator.id])}
        trigger={
          <Button size="sm" variant="ghost">
            Release
          </Button>
        }
      />
    );
  }
  if (!creator.released) {
    return (
      <Button variant="ghost" size="sm" onClick={() => onUnapprove(creator.id)}>
        <Undo2 className="size-3.5" />
        Undo
      </Button>
    );
  }
  return null;
}

function ExpandedDetails({ creator }: { creator: V2Creator }) {
  const converted = convertedCents(creator);
  const rate = FX_RATES[creator.currency];

  return (
    <div className="border-t bg-muted/10 px-4 py-4">
      <div className="grid gap-6 sm:grid-cols-4">
        <Meta label="Payout mode">
          {creator.payoutMode === "auto" ? "Automatic" : "Manual"}
        </Meta>
        {converted !== null && rate && (
          <Meta label="Creator receives">
            <span className="font-mono tabular-nums">
              ≈ {formatCurrency(converted, creator.currency)}
            </span>
            <p className="mt-0.5 text-xs text-muted-foreground">
              1 {CAMPAIGN_CURRENCY} = {rate.toFixed(4)} {creator.currency}
            </p>
          </Meta>
        )}
        <Meta label="Transfer">
          {creator.released ? (
            <a
              href="https://dashboard.stripe.com/connect/transfers/tr_mock"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-mono text-xs underline-offset-4 hover:underline"
            >
              tr_{creator.id.slice(3)}
              <ArrowUpRight className="size-3" />
            </a>
          ) : (
            <span className="text-muted-foreground">Not released</span>
          )}
        </Meta>
        <Meta label="Self-billed invoice">
          {creator.selfBilled === "issued" ? (
            <a
              href="https://invoice.stripe.com/i/mock"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 underline-offset-4 hover:underline"
            >
              View invoice
              <ArrowUpRight className="size-3" />
            </a>
          ) : creator.selfBilled === "failed" ? (
            <span className="text-destructive">Failed</span>
          ) : (
            <span className="text-muted-foreground">Issues after release</span>
          )}
        </Meta>
      </div>
    </div>
  );
}

function Meta({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  );
}

function EditBriefPopover({
  creator,
  onEditBrief,
}: {
  creator: V2Creator;
  onEditBrief: (creatorId: string, brief: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(creator.brief);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValue(creator.brief);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Edit ${creator.name}'s deliverable brief`}
          className="shrink-0 text-muted-foreground/60 hover:text-foreground"
        >
          <Pencil className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2" align="start">
        <p className="text-xs font-medium text-muted-foreground">
          Edit deliverable brief
        </p>
        <Textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          rows={3}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onEditBrief(creator.id, value);
              setOpen(false);
            }}
          >
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
