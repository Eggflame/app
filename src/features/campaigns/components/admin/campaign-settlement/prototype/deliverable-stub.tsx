"use client";

// PROTOTYPE (throwaway) - the future deliverable detail page, opened via the
// arrow icon on E4 cards. Everything editable in place, plus short-link
// performance. Mock data only.

import { ArrowLeft, ArrowUpRight, Check, Copy, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionLabel } from "../section-label";
import { RichFieldBlock } from "./proto-shared";

const DAILY_CLICKS = [
  12, 18, 9, 22, 31, 54, 61, 48, 37, 29, 33, 41, 26, 19,
].map((clicks, index) => ({ day: `Jul ${10 + index}`, clicks }));

const REFERRERS = [
  { source: "linkedin.com", share: 61 },
  { source: "direct", share: 24 },
  { source: "lnkd.in", share: 9 },
  { source: "other", share: 6 },
];

type StubPublication = { platform: string; channel: string; date: string };

export function DeliverableStub({
  name = "Maya Okafor",
  brief,
  amount: amountProp,
  status,
  slug = "k3xwpdq",
  destination: destinationProp,
  publication: publicationProp,
}: {
  name?: string;
  brief?: string;
  amount?: string;
  status?: string;
  slug?: string | null;
  destination?: string;
  publication?: StubPublication | null;
}) {
  const router = useRouter();
  const handle = `@${name.toLowerCase().replace(/\s+/g, "")}`;
  const [approved, setApproved] = useState(status === "approved");
  const [copied, setCopied] = useState(false);
  const [destination, setDestination] = useState(
    destinationProp ?? "https://example.com/launch",
  );
  const [postUrl, setPostUrl] = useState(
    "https://linkedin.com/posts/mayaokafor-beta",
  );
  const [title, setTitle] = useState(
    brief ?? "LinkedIn post announcing the beta",
  );
  const [amount, setAmount] = useState(amountProp ?? "€1,800.00");
  const [publication, setPublication] = useState<StubPublication | null>(
    publicationProp !== undefined
      ? publicationProp
      : { platform: "LinkedIn", channel: "@mayaokafor", date: "Jul 12" },
  );
  const maxClicks = Math.max(...DAILY_CLICKS.map((d) => d.clicks));

  return (
    <div className="container mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to campaign
        </button>
        <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-warning">
          Prototype stub
        </span>
      </div>

      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <InlineTitle value={title} onChange={setTitle} />
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <span>{name}</span>
            <span>·</span>
            <span>Launch week</span>
            <span>·</span>
            <span className="font-mono text-xs">
              <InlineText
                value={amount}
                onChange={setAmount}
                editAriaLabel="Edit line item amount"
                suffix=" line item"
              />
            </span>
          </p>
        </div>
        {approved ? (
          <span className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-3 py-1 text-xs text-success">
              <Check className="size-3.5" />
              Approved
            </span>
            <button
              type="button"
              onClick={() => setApproved(false)}
              className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Undo
            </button>
          </span>
        ) : (
          <Button
            size="sm"
            className="shrink-0"
            onClick={() => setApproved(true)}
          >
            <Check className="size-3.5" />
            Approve deliverable
          </Button>
        )}
      </header>

      <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <section>
            <SectionLabel>Brief</SectionLabel>
            <RichFieldBlock
              value={
                brief ??
                "LinkedIn post announcing the beta, with a demo clip. Mention the free tier, tag the brand account, link through the short link. One revision round included."
              }
              addLabel="Add deliverable brief"
              placeholder="Describe the deliverable"
              editAriaLabel="Edit deliverable brief"
            />
          </section>

          <section>
            <SectionLabel>Link performance</SectionLabel>
            {slug ? (
              <div className="mt-2 space-y-3">
                <p className="text-sm">
                  412 clicks
                  <span className="text-muted-foreground">
                    {" "}
                    · 298 unique · 41 filtered as bots
                  </span>
                </p>
                <div>
                  <div className="flex h-16 items-end gap-1">
                    {DAILY_CLICKS.map((day) => (
                      <div
                        key={day.day}
                        title={`${day.day} · ${day.clicks} clicks`}
                        className="flex-1 rounded-sm bg-primary/60 transition-colors hover:bg-primary"
                        style={{ height: `${(day.clicks / maxClicks) * 100}%` }}
                      />
                    ))}
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] tabular-nums text-muted-foreground">
                    <span>Jul 10</span>
                    <span>Jul 23</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {REFERRERS.map((referrer) => (
                    <div
                      key={referrer.source}
                      className="flex items-center gap-3 text-xs"
                    >
                      <span className="w-24 shrink-0 truncate text-muted-foreground">
                        {referrer.source}
                      </span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary/60"
                          style={{ width: `${referrer.share}%` }}
                        />
                      </span>
                      <span className="w-8 shrink-0 text-right tabular-nums text-muted-foreground">
                        {referrer.share}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                No clicks yet, the short link hasn't been minted.
              </p>
            )}
          </section>

          <section>
            <SectionLabel>Activity</SectionLabel>
            <ol className="mt-2">
              {publication && (
                <li className="relative flex items-baseline gap-3 border-l py-1.5 pl-4">
                  <span className="absolute top-[11px] -left-[4.5px] size-2 rounded-full border border-border bg-background" />
                  <span className="w-32 shrink-0 text-xs tabular-nums text-muted-foreground">
                    Jul 12, 09:41 AM
                  </span>
                  <span className="text-[13px]">
                    Marked published on {publication.platform}
                  </span>
                </li>
              )}
              {slug && (
                <li className="relative flex items-baseline gap-3 border-l py-1.5 pl-4">
                  <span className="absolute top-[11px] -left-[4.5px] size-2 rounded-full border border-border bg-background" />
                  <span className="w-32 shrink-0 text-xs tabular-nums text-muted-foreground">
                    Jul 10, 02:17 PM
                  </span>
                  <span className="text-[13px]">
                    Short link minted · eggfla.me/{slug}
                  </span>
                </li>
              )}
              <li className="relative flex items-baseline gap-3 border-l py-1.5 pl-4">
                <span className="absolute top-[11px] -left-[4.5px] size-2 rounded-full border border-border bg-background" />
                <span className="w-32 shrink-0 text-xs tabular-nums text-muted-foreground">
                  Jul 08, 10:02 AM
                </span>
                <span className="text-[13px]">Deliverable created</span>
              </li>
            </ol>
          </section>
        </div>

        <div className="space-y-4">
          <section className="rounded-lg border p-4">
            <SectionLabel>Publication</SectionLabel>
            {publication ? (
              <div className="mt-2 space-y-1.5 text-sm">
                <p className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" />
                  <span>Published</span>
                  <InlineText
                    value={publication.date}
                    onChange={(date) =>
                      setPublication({ ...publication, date })
                    }
                    editAriaLabel="Edit publish date"
                  />
                </p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <InlineText
                    value={publication.platform}
                    onChange={(platform) =>
                      setPublication({ ...publication, platform })
                    }
                    editAriaLabel="Edit platform"
                  />
                  <span>·</span>
                  <InlineText
                    value={publication.channel}
                    onChange={(channel) =>
                      setPublication({ ...publication, channel })
                    }
                    editAriaLabel="Edit channel"
                  />
                </p>
                <InlineUrl
                  value={postUrl}
                  label="View post"
                  editAriaLabel="Edit post URL"
                  onChange={setPostUrl}
                />
                <button
                  type="button"
                  onClick={() => setPublication(null)}
                  className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Mark unpublished
                </button>
              </div>
            ) : (
              <div className="mt-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    setPublication({
                      platform: "LinkedIn",
                      channel: handle,
                      date: "Aug 10",
                    })
                  }
                >
                  Mark published
                </Button>
              </div>
            )}
          </section>

          <section className="rounded-lg border p-4">
            <SectionLabel>Short link</SectionLabel>
            {slug ? (
              <div className="mt-2 space-y-1.5">
                <p className="flex items-center gap-1.5 font-mono text-sm">
                  eggfla.me/{slug}
                  <button
                    type="button"
                    aria-label="Copy link"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `https://eggfla.me/${slug}`,
                      );
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1200);
                    }}
                  >
                    {copied ? (
                      <Check className="size-3" />
                    ) : (
                      <Copy className="size-3" />
                    )}
                  </button>
                </p>
                <InlineUrl
                  value={destination}
                  label={`Points to ${destination}`}
                  editAriaLabel="Repoint link"
                  onChange={setDestination}
                  plain
                />
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                No link minted yet
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function InlineTitle({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (editing) {
    return (
      <span className="flex items-center gap-2">
        <Input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              onChange(draft);
              setEditing(false);
            }
            if (event.key === "Escape") setEditing(false);
          }}
          className="h-8 text-lg font-semibold"
        />
        <button
          type="button"
          aria-label="Save title"
          onClick={() => {
            onChange(draft);
            setEditing(false);
          }}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <Check className="size-4" />
        </button>
      </span>
    );
  }

  return (
    <h1 className="group flex items-center gap-2 text-xl font-semibold">
      <span className="truncate">{value}</span>
      <button
        type="button"
        aria-label="Edit title"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
      >
        <Pencil className="size-3.5" />
      </button>
    </h1>
  );
}

function InlineText({
  value,
  onChange,
  editAriaLabel,
  suffix,
}: {
  value: string;
  onChange: (next: string) => void;
  editAriaLabel: string;
  suffix?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (editing) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              onChange(draft);
              setEditing(false);
            }
            if (event.key === "Escape") setEditing(false);
          }}
          className="h-6 w-32 text-xs"
        />
        <button
          type="button"
          aria-label={`Save ${editAriaLabel.toLowerCase()}`}
          onClick={() => {
            onChange(draft);
            setEditing(false);
          }}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <Check className="size-3" />
        </button>
      </span>
    );
  }

  return (
    <span className="group/it inline-flex items-center gap-1">
      <span>
        {value}
        {suffix}
      </span>
      <button
        type="button"
        aria-label={editAriaLabel}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/it:opacity-100 hover:text-foreground"
      >
        <Pencil className="size-3" />
      </button>
    </span>
  );
}

function InlineUrl({
  value,
  label,
  editAriaLabel,
  onChange,
  plain = false,
}: {
  value: string;
  label: string;
  editAriaLabel: string;
  onChange: (next: string) => void;
  plain?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (editing) {
    return (
      <span className="flex items-center gap-1.5">
        <Input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              onChange(draft);
              setEditing(false);
            }
            if (event.key === "Escape") setEditing(false);
          }}
          className="h-7 text-xs"
        />
        <button
          type="button"
          aria-label={`Save ${editAriaLabel.toLowerCase()}`}
          onClick={() => {
            onChange(draft);
            setEditing(false);
          }}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <Check className="size-3" />
        </button>
      </span>
    );
  }

  return (
    <span className="group/url flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      {plain ? (
        <span className="truncate">{label}</span>
      ) : (
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
        >
          {label}
          <ArrowUpRight className="size-3" />
        </a>
      )}
      <button
        type="button"
        aria-label={editAriaLabel}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className="shrink-0 opacity-0 transition-opacity group-hover/url:opacity-100 hover:text-foreground"
      >
        <Pencil className="size-3" />
      </button>
    </span>
  );
}
