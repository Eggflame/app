"use client";

// PROTOTYPE (throwaway) — shared atoms and mock data for the campaign-page
// split variants. Delete this folder once a variant wins.

import { Check, Copy, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { SectionLabel } from "../section-label";
import type { SettlementRow } from "../types";

export type ProtoPublication = {
  platform: string;
  channel: string;
  publishedAt: string;
};

export type ProtoRow = SettlementRow & {
  publication: ProtoPublication | null;
  isMock: boolean;
};

const MOCK_BASE = {
  estimatedCents: null,
  creatorOrganizationId: "",
  payoutMode: "manual" as const,
  invoicePaid: true,
  isMock: true,
};

const MOCK_ROWS: ProtoRow[] = [
  {
    ...MOCK_BASE,
    lineItemId: "mock-ready",
    brief: "LinkedIn post announcing the beta, with a demo clip",
    amountCents: 180000,
    creatorName: "Maya Okafor",
    creatorCurrency: "eur",
    deliverable: { id: "mock-ready-d", status: "approved" },
    trackedLink: {
      slug: "k3xwpdq",
      destinationUrl: "https://example.com/launch",
      shortUrl: "https://eggfla.me/k3xwpdq",
    },
    publication: {
      platform: "LinkedIn",
      channel: "@mayaokafor",
      publishedAt: "Jul 12",
    },
    payout: {
      id: "mock-ready-p",
      transferId: null,
      transferUrl: null,
      transferAmount: null,
      transferCurrency: null,
      selfBilling: "pending",
      selfBilledUrl: null,
      selfBilledNumber: null,
    },
    eligible: true,
  },
  {
    ...MOCK_BASE,
    lineItemId: "mock-pending",
    brief: "Substack deep-dive on the data pipeline, 1500 words",
    amountCents: 320000,
    creatorName: "Jonas Weber",
    creatorCurrency: "usd",
    estimatedCents: 348000,
    deliverable: { id: "mock-pending-d", status: "pending" },
    trackedLink: null,
    publication: {
      platform: "Substack",
      channel: "jonasweber.substack.com",
      publishedAt: "Jul 18",
    },
    payout: {
      id: "mock-pending-p",
      transferId: null,
      transferUrl: null,
      transferAmount: null,
      transferCurrency: null,
      selfBilling: "pending",
      selfBilledUrl: null,
      selfBilledNumber: null,
    },
    eligible: false,
  },
  {
    ...MOCK_BASE,
    lineItemId: "mock-done",
    brief: "YouTube integration segment, 90 seconds mid-roll",
    amountCents: 540000,
    creatorName: "Priya Natarajan",
    creatorCurrency: "eur",
    deliverable: { id: "mock-done-d", status: "approved" },
    trackedLink: {
      slug: "vb8trnm",
      destinationUrl: "https://example.com/launch?src=yt",
      shortUrl: "https://eggfla.me/vb8trnm",
    },
    publication: {
      platform: "YouTube",
      channel: "Priya Codes",
      publishedAt: "Jul 02",
    },
    payout: {
      id: "mock-done-p",
      transferId: "tr_mock",
      transferUrl: null,
      transferAmount: 540000,
      transferCurrency: "eur",
      selfBilling: "issued",
      selfBilledUrl: null,
      selfBilledNumber: "SB-2026-014",
    },
    eligible: false,
  },
  {
    ...MOCK_BASE,
    lineItemId: "mock-failed",
    brief: "Newsletter feature with launch-week discount code",
    amountCents: 95000,
    creatorName: "Tom Aldridge",
    creatorCurrency: "gbp",
    estimatedCents: 81000,
    deliverable: { id: "mock-failed-d", status: "approved" },
    trackedLink: {
      slug: "q7hfwzs",
      destinationUrl: "https://example.com/launch?src=nl",
      shortUrl: "https://eggfla.me/q7hfwzs",
    },
    publication: null,
    payout: {
      id: "mock-failed-p",
      transferId: "tr_mock2",
      transferUrl: null,
      transferAmount: 81240,
      transferCurrency: "gbp",
      selfBilling: "failed",
      selfBilledUrl: null,
      selfBilledNumber: null,
    },
    eligible: false,
  },
];

export function buildProtoRows(rows: SettlementRow[]): ProtoRow[] {
  const real: ProtoRow[] = rows.map((row, index) => ({
    ...row,
    publication:
      index === 0 && row.deliverable
        ? { platform: "LinkedIn", channel: "@janedoe", publishedAt: "Jul 08" }
        : null,
    isMock: false,
  }));
  return [...real, ...MOCK_ROWS];
}

/** Runs a state update inside a view transition so cards morph to their new spot. */
export function withViewTransition(update: () => void) {
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => void;
  };
  if (doc.startViewTransition) {
    doc.startViewTransition(() => flushSync(update));
  } else {
    update();
  }
}

/** Local approve/release overrides so variant controls feel live without mutations. */
export function useProtoState(rows: ProtoRow[]) {
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const [unapprovedIds, setUnapprovedIds] = useState<Set<string>>(new Set());
  const [releasedIds, setReleasedIds] = useState<Set<string>>(new Set());
  const [retriedIds, setRetriedIds] = useState<Set<string>>(new Set());

  const effective = rows.map((row): ProtoRow => {
    const payoutBase =
      row.payout && retriedIds.has(row.payout.id)
        ? {
            ...row.payout,
            selfBilling: "issued" as const,
            selfBilledNumber: row.payout.selfBilledNumber ?? "SB-2026-021",
          }
        : row.payout;
    if (!row.deliverable) return { ...row, payout: payoutBase };
    const approved =
      (row.deliverable.status === "approved" ||
        approvedIds.has(row.deliverable.id)) &&
      !unapprovedIds.has(row.deliverable.id);
    const released =
      payoutBase != null &&
      (payoutBase.transferId != null || releasedIds.has(payoutBase.id));
    return {
      ...row,
      deliverable: {
        ...row.deliverable,
        status: approved ? "approved" : "pending",
      },
      payout:
        payoutBase && released
          ? { ...payoutBase, transferId: payoutBase.transferId ?? "tr_proto" }
          : payoutBase,
      eligible: approved && !released && row.invoicePaid && payoutBase != null,
    };
  });

  const approve = (deliverableId: string) =>
    withViewTransition(() => {
      setUnapprovedIds((prev) => withoutAll(prev, [deliverableId]));
      setApprovedIds((prev) => withAll(prev, [deliverableId]));
    });
  const approveMany = (deliverableIds: string[]) =>
    withViewTransition(() => {
      setUnapprovedIds((prev) => withoutAll(prev, deliverableIds));
      setApprovedIds((prev) => withAll(prev, deliverableIds));
    });
  const unapprove = (deliverableId: string) =>
    withViewTransition(() => {
      setApprovedIds((prev) => withoutAll(prev, [deliverableId]));
      setUnapprovedIds((prev) => withAll(prev, [deliverableId]));
    });
  const releasePayout = (payoutId: string) =>
    withViewTransition(() =>
      setReleasedIds((prev) => withAll(prev, [payoutId])),
    );
  const releaseMany = (payoutIds: string[]) =>
    withViewTransition(() =>
      setReleasedIds((prev) => withAll(prev, payoutIds)),
    );
  const retrySelfBilling = (payoutId: string) =>
    withViewTransition(() =>
      setRetriedIds((prev) => withAll(prev, [payoutId])),
    );

  return {
    rows: effective,
    approve,
    approveMany,
    unapprove,
    releasePayout,
    releaseMany,
    retrySelfBilling,
  };
}

function withAll(set: Set<string>, ids: string[]) {
  const next = new Set(set);
  for (const id of ids) next.add(id);
  return next;
}

function withoutAll(set: Set<string>, ids: string[]) {
  const next = new Set(set);
  for (const id of ids) next.delete(id);
  return next;
}

export function actionRank(row: ProtoRow): number {
  if (row.deliverable && row.deliverable.status !== "approved") return 0;
  if (row.payout?.selfBilling === "failed" && row.payout.transferId) return 1;
  if (row.eligible) return 2;
  if (!row.payout?.transferId) return 3;
  return 4;
}

const ACTION_GROUPS = [
  { label: "Needs action", min: 0, max: 2 },
  { label: "Waiting", min: 3, max: 3 },
  { label: "Settled", min: 4, max: 4 },
];

export function groupByAction(rows: ProtoRow[]) {
  const ranked = [...rows].sort((a, b) => actionRank(a) - actionRank(b));
  return ACTION_GROUPS.map((group) => ({
    label: group.label,
    rows: ranked.filter((row) => {
      const rank = actionRank(row);
      return rank >= group.min && rank <= group.max;
    }),
  })).filter((group) => group.rows.length > 0);
}

export function statusPhrase(row: ProtoRow): {
  label: string;
  tone: "muted" | "ready" | "failure";
} {
  if (row.payout?.transferId) {
    if (row.payout.selfBilling === "failed")
      return { label: "Released · self-billing failed", tone: "failure" };
    if (row.payout.selfBilling === "pending")
      return { label: "Released · self-billing pending", tone: "muted" };
    return { label: "Released · self-billed", tone: "muted" };
  }
  if (row.eligible) return { label: "Ready to release", tone: "ready" };
  if (row.deliverable?.status !== "approved")
    return { label: "Awaiting sign-off", tone: "muted" };
  if (!row.invoicePaid)
    return { label: "Awaiting invoice payment", tone: "muted" };
  return { label: "Awaiting payout", tone: "muted" };
}

export function statusToneClass(tone: "muted" | "ready" | "failure") {
  if (tone === "failure") return "text-destructive";
  if (tone === "ready") return "text-foreground";
  return "text-muted-foreground";
}

export const STUB_DETAIL_HREF = "/admin/prototype-redesign/deliverable";

export function stubDetailHref(row: ProtoRow, currency: string) {
  const params = new URLSearchParams({
    name: row.creatorName,
    brief: row.brief,
    amount: formatCurrency(row.amountCents, currency),
    status: row.deliverable?.status ?? "pending",
  });
  if (row.trackedLink) {
    params.set("slug", row.trackedLink.slug);
    params.set("dest", row.trackedLink.destinationUrl);
  }
  if (row.publication) {
    params.set("platform", row.publication.platform);
    if (row.publication.channel) params.set("channel", row.publication.channel);
    params.set("date", row.publication.publishedAt);
  }
  return `${STUB_DETAIL_HREF}?${params.toString()}`;
}

export function useRowNavigate() {
  const router = useRouter();
  return (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        "a,button,input,textarea,[role='checkbox'],[role='menuitem']",
      )
    )
      return;
    router.push(STUB_DETAIL_HREF);
  };
}

export function InitialsAvatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
      {initials}
    </span>
  );
}

export function ShortLink({ shortUrl }: { shortUrl: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="truncate font-mono text-xs">
        {shortUrl.replace(/^https?:\/\//, "")}
      </span>
      <button
        type="button"
        aria-label="Copy link"
        className="-m-1 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
        onClick={() => {
          navigator.clipboard.writeText(shortUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      </button>
    </span>
  );
}

export function PublicationChip({
  publication,
}: {
  publication: ProtoPublication | null;
}) {
  if (!publication)
    return <span className="text-xs text-muted-foreground">Not published</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Check className="size-3 text-success" />
      {publication.platform} · {publication.publishedAt}
    </span>
  );
}

export function RichFieldBlock({
  value,
  addLabel,
  placeholder,
  editAriaLabel,
  collapsible = false,
}: {
  value: string | null;
  addLabel: string;
  placeholder: string;
  editAriaLabel: string;
  collapsible?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const current = draft ?? value ?? "";

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure overflow when the rendered content changes
  useEffect(() => {
    const el = contentRef.current;
    if (!collapsible || expanded || !el) return;
    setOverflowing(el.scrollHeight > el.clientHeight + 1);
  }, [collapsible, expanded, current]);

  if (editing) {
    return (
      <div className="mt-2 space-y-2">
        <RichTextEditor
          autoFocus
          defaultMarkdown={current}
          onMarkdownChange={setDraft}
          placeholder={placeholder}
        />
        <div className="flex items-center justify-between">
          <p className="text-[10px] text-muted-foreground">
            Prototype only, not saved
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => withViewTransition(() => setEditing(false))}
          >
            Done
          </Button>
        </div>
      </div>
    );
  }

  if (current.trim() === "") {
    return (
      <button
        type="button"
        onClick={() => withViewTransition(() => setEditing(true))}
        className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <Plus className="size-3.5" />
        {addLabel}
      </button>
    );
  }

  return (
    <div className="group mt-1 flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <div
          ref={contentRef}
          className={
            collapsible && !expanded
              ? `max-h-10 overflow-hidden ${overflowing ? "[mask-image:linear-gradient(to_bottom,black_45%,transparent)]" : ""}`
              : undefined
          }
        >
          <RichTextContent markdown={current} className="text-sm" />
        </div>
        {collapsible && (overflowing || expanded) && (
          <button
            type="button"
            onClick={() =>
              withViewTransition(() => setExpanded((prev) => !prev))
            }
            className="mt-1 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label={editAriaLabel}
        onClick={() => withViewTransition(() => setEditing(true))}
        className="-m-1 mt-[-0.125rem] shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Pencil className="size-3" />
      </button>
    </div>
  );
}

export function BriefBlock({ brief }: { brief: string | null }) {
  return (
    <section className="flex flex-col">
      <SectionLabel>Brief</SectionLabel>
      <div className="mt-2 flex-1 rounded-lg border px-4 py-3">
        <RichFieldBlock
          value={brief}
          addLabel="Add brief"
          placeholder="Add a brief"
          editAriaLabel="Edit brief"
        />
      </div>
    </section>
  );
}

export function NotesBlock({
  internalNotes,
}: {
  internalNotes: string | null;
}) {
  return (
    <section className="flex flex-col">
      <SectionLabel>Internal notes</SectionLabel>
      <div className="mt-2 flex-1 rounded-lg border px-4 py-3">
        <RichFieldBlock
          value={internalNotes}
          addLabel="Add note"
          placeholder="Add a note (only visible to admins)"
          editAriaLabel="Edit notes"
        />
      </div>
    </section>
  );
}
