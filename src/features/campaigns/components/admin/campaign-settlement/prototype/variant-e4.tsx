"use client";

// PROTOTYPE variant E4 - "Expanding cards", the reference point. Grouped
// creator cards; clicking expands the card inline for quick edits (brief,
// short link, publication). The deliverable page opens from the expanded
// footer. State lives in PrototypeSplit so the money strip stays in sync.

import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Link2,
  Pencil,
  RotateCcw,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import {
  groupByAction,
  InitialsAvatar,
  type ProtoRow,
  PublicationChip,
  RichFieldBlock,
  ShortLink,
  statusPhrase,
  statusToneClass,
  stubDetailHref,
  withViewTransition,
} from "./proto-shared";

function protoSlug(id: string) {
  let hash = 2166136261;
  for (const char of id) {
    hash = ((hash ^ char.charCodeAt(0)) * 16777619) >>> 0;
  }
  return hash.toString(36).padStart(7, "0").slice(0, 7);
}

export function VariantE4({
  rows,
  currency,
  onApprove,
  onUndo,
  onRelease,
  onRetry,
}: {
  rows: ProtoRow[];
  currency: string;
  onApprove: (deliverableId: string) => void;
  onUndo: (deliverableId: string) => void;
  onRelease: (payoutId: string) => void;
  onRetry: (payoutId: string) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [minted, setMinted] = useState<Record<string, string>>({});
  const [publishedIds, setPublishedIds] = useState<Set<string>>(new Set());
  const [repointed, setRepointed] = useState<Record<string, string>>({});

  const effective = rows.map((row): ProtoRow => {
    const slug = protoSlug(row.lineItemId);
    const mintedUrl = minted[row.lineItemId];
    const trackedLink =
      row.trackedLink ??
      (mintedUrl
        ? {
            slug,
            destinationUrl: mintedUrl,
            shortUrl: `https://eggfla.me/${slug}`,
          }
        : null);
    return {
      ...row,
      trackedLink: trackedLink
        ? {
            ...trackedLink,
            destinationUrl:
              repointed[row.lineItemId] ?? trackedLink.destinationUrl,
          }
        : null,
      publication:
        row.publication ??
        (publishedIds.has(row.lineItemId)
          ? { platform: "Published", channel: "", publishedAt: "Aug 09" }
          : null),
    };
  });

  const groups = groupByAction(effective);

  const mint = (lineItemId: string, url: string) =>
    withViewTransition(() =>
      setMinted((prev) => ({ ...prev, [lineItemId]: url })),
    );
  const publish = (lineItemId: string) =>
    withViewTransition(() =>
      setPublishedIds((prev) => new Set(prev).add(lineItemId)),
    );
  const repoint = (lineItemId: string, url: string) =>
    setRepointed((prev) => ({ ...prev, [lineItemId]: url }));

  return (
    <section>
      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {group.label} · {group.rows.length}
            </p>
            <ul className="space-y-3">
              {group.rows.map((row) => (
                <ExpandingCard
                  key={row.lineItemId}
                  row={row}
                  currency={currency}
                  expanded={expandedId === row.lineItemId}
                  onToggle={() =>
                    withViewTransition(() =>
                      setExpandedId((prev) =>
                        prev === row.lineItemId ? null : row.lineItemId,
                      ),
                    )
                  }
                  onApprove={onApprove}
                  onUndo={onUndo}
                  onRelease={onRelease}
                  onRetry={onRetry}
                  onMint={mint}
                  onPublish={publish}
                  onRepoint={repoint}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function ExpandingCard({
  row,
  currency,
  expanded,
  onToggle,
  onApprove,
  onUndo,
  onRelease,
  onRetry,
  onMint,
  onPublish,
  onRepoint,
}: {
  row: ProtoRow;
  currency: string;
  expanded: boolean;
  onToggle: () => void;
  onApprove: (deliverableId: string) => void;
  onUndo: (deliverableId: string) => void;
  onRelease: (payoutId: string) => void;
  onRetry: (payoutId: string) => void;
  onMint: (lineItemId: string, url: string) => void;
  onPublish: (lineItemId: string) => void;
  onRepoint: (lineItemId: string, url: string) => void;
}) {
  const phrase = statusPhrase(row);
  const deliverable = row.deliverable;
  const canUndo =
    deliverable?.status === "approved" && row.payout?.transferId == null;
  const toggle = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        "a,button,input,textarea,[role='checkbox'],[contenteditable='true']",
      )
    )
      return;
    onToggle();
  };
  return (
    <li
      onClick={toggle}
      style={{ viewTransitionName: `card-${row.lineItemId}` }}
      className="cursor-pointer overflow-hidden rounded-lg border transition-colors hover:bg-muted/30 active:bg-muted/50"
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <InitialsAvatar name={row.creatorName} />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-2 text-sm font-medium">
            {row.creatorName}
            {row.isMock && (
              <span className="text-[10px] font-normal text-muted-foreground">
                mock
              </span>
            )}
          </p>
          <p className="mt-0.5 text-sm text-foreground/90">{row.brief}</p>
          <p className="mt-1.5 flex items-center gap-3">
            <PublicationChip publication={row.publication} />
            {row.trackedLink ? (
              <ShortLink shortUrl={row.trackedLink.shortUrl} />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!expanded) onToggle();
                }}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                <Link2 className="size-3" />
                Mint link
              </button>
            )}
          </p>
        </div>
        <span className="flex items-center gap-2">
          <RowNextAction
            row={row}
            currency={currency}
            onRelease={onRelease}
            onRetry={onRetry}
            onPublish={onPublish}
          />
          <button
            type="button"
            aria-label="Details"
            aria-expanded={expanded}
            onClick={onToggle}
            className="-m-1.5 rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronRight
              className={`size-4 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
            />
          </button>
        </span>
      </div>
      {expanded && (
        <div
          onClick={(event) => event.stopPropagation()}
          className="cursor-default space-y-4 border-t px-4 py-3"
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Deliverable brief
            </p>
            <RichFieldBlock
              value={row.brief}
              addLabel="Add deliverable brief"
              placeholder="Describe the deliverable"
              editAriaLabel="Edit deliverable brief"
            />
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Short link
            </p>
            {row.trackedLink ? (
              <div className="mt-1 flex items-center gap-3">
                <ShortLink shortUrl={row.trackedLink.shortUrl} />
                <RepointControl
                  destinationUrl={row.trackedLink.destinationUrl}
                  onRepoint={(url) => onRepoint(row.lineItemId, url)}
                />
              </div>
            ) : (
              <MintControl onMint={(url) => onMint(row.lineItemId, url)} />
            )}
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Publication
            </p>
            {row.publication ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {row.publication.platform}
                {row.publication.channel && ` · ${row.publication.channel}`} ·{" "}
                {row.publication.publishedAt}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Not published
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-4 py-2">
        <span className={`text-xs ${statusToneClass(phrase.tone)}`}>
          {phrase.label}
        </span>
        <span className="flex items-center gap-3">
          {expanded &&
            deliverable &&
            (deliverable.status === "pending" ? (
              <Button
                variant="outline"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => onApprove(deliverable.id)}
              >
                <Check className="size-3" />
                Approve
              </Button>
            ) : (
              <>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-xs"
                >
                  <Link href={stubDetailHref(row, currency)}>
                    Open deliverable
                    <ArrowUpRight className="size-3" />
                  </Link>
                </Button>
                {canUndo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs text-muted-foreground"
                    onClick={() => onUndo(deliverable.id)}
                  >
                    <RotateCcw className="size-3" />
                    Undo approval
                  </Button>
                )}
              </>
            ))}
          <span className="text-right">
            <span className="font-mono text-sm tabular-nums">
              {formatCurrency(row.amountCents, currency)}
            </span>
            {row.creatorCurrency.toUpperCase() !== currency.toUpperCase() && (
              <span className="ml-2 font-mono text-xs tabular-nums text-muted-foreground">
                {row.payout?.transferAmount != null &&
                row.payout.transferCurrency != null
                  ? `≈ ${formatCurrency(
                      row.payout.transferAmount,
                      row.payout.transferCurrency,
                    )}`
                  : row.estimatedCents != null
                    ? `≈ ${formatCurrency(row.estimatedCents, row.creatorCurrency)}`
                    : null}
              </span>
            )}
          </span>
        </span>
      </div>
    </li>
  );
}

function RepointControl({
  destinationUrl,
  onRepoint,
}: {
  destinationUrl: string;
  onRepoint: (url: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(destinationUrl);

  if (editing) {
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <Input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              onRepoint(draft);
              setEditing(false);
            }
            if (event.key === "Escape") setEditing(false);
          }}
          className="h-7 max-w-xs text-xs"
        />
        <button
          type="button"
          aria-label="Save destination"
          onClick={() => {
            onRepoint(draft);
            setEditing(false);
          }}
          className="-m-1 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Check className="size-3" />
        </button>
      </span>
    );
  }

  return (
    <span className="group/repoint flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <span className="truncate">→ {destinationUrl}</span>
      <button
        type="button"
        aria-label="Repoint link"
        onClick={() => {
          setDraft(destinationUrl);
          setEditing(true);
        }}
        className="-m-1 shrink-0 rounded p-1 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/repoint:opacity-100"
      >
        <Pencil className="size-3" />
      </button>
    </span>
  );
}

function MintControl({ onMint }: { onMint: (url: string) => void }) {
  const [url, setUrl] = useState("");
  const submit = () => {
    if (url.trim()) onMint(url.trim());
  };
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <Input
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") submit();
        }}
        placeholder="https://destination.example.com"
        className="h-7 max-w-xs text-xs"
      />
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={!url.trim()}
        onClick={submit}
      >
        <Link2 className="size-3" />
        Mint link
      </Button>
    </div>
  );
}

function RowNextAction({
  row,
  currency,
  onRelease,
  onRetry,
  onPublish,
}: {
  row: ProtoRow;
  currency: string;
  onRelease: (payoutId: string) => void;
  onRetry: (payoutId: string) => void;
  onPublish: (lineItemId: string) => void;
}) {
  if (row.deliverable?.status === "pending") {
    return (
      <Button asChild size="sm" className="h-7 px-2.5 text-xs">
        <Link href={stubDetailHref(row, currency)}>
          Review
          <ArrowUpRight className="size-3" />
        </Link>
      </Button>
    );
  }
  if (row.payout?.selfBilling === "failed" && row.payout.transferId) {
    const payoutId = row.payout.id;
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        onClick={() => onRetry(payoutId)}
      >
        <RotateCcw className="size-3" />
        Retry invoice
      </Button>
    );
  }
  if (row.deliverable?.status === "approved" && !row.publication) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        onClick={() => onPublish(row.lineItemId)}
      >
        Mark published
      </Button>
    );
  }
  if (row.eligible && row.payout) {
    const payoutId = row.payout.id;
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        onClick={() => onRelease(payoutId)}
      >
        <Send className="size-3" />
        Release
      </Button>
    );
  }
  return null;
}
