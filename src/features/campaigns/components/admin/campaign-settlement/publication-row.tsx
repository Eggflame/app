"use client";

import { ArrowUpRight, Pencil } from "lucide-react";
import { useState } from "react";
import { ChannelHandleLink } from "@/components/shared/channel-handle-link";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { formatDate } from "@/lib/format";
import { LabeledRow } from "./labeled-row";
import { PostUrlForm, type SavedPublication } from "./post-url-form";

function shortenUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host.replace(/^www\./, "")}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}

export function PublicationRow({
  deliverableId,
  creatorName,
  publication,
  channels,
  channelId,
  interactive,
}: {
  deliverableId: string;
  creatorName: string;
  publication: DeliverablePublication | null;
  channels: PublicationChannel[];
  channelId: string | null;
  interactive: boolean;
}) {
  const [current, setCurrent] = useState(publication);
  const [editing, setEditing] = useState(false);
  const [savedChannelId, setSavedChannelId] = useState(channelId);

  const applySaved = (saved: SavedPublication) => {
    setCurrent({
      url: saved.publishedUrl,
      publishedAt: saved.publishedAt,
      channel:
        channels.find((c) => c.id === saved.channelId) ??
        current?.channel ??
        null,
    });
    setSavedChannelId(saved.channelId);
    setEditing(false);
  };

  if (!current) {
    return (
      <LabeledRow label="Published post" data-testid="deliverable-publication">
        {interactive ? (
          <PostUrlForm
            mode="publish"
            deliverableId={deliverableId}
            creatorName={creatorName}
            channels={channels}
            onSaved={applySaved}
          />
        ) : (
          <p className="pt-0.5 text-sm text-muted-foreground">
            Not published yet
          </p>
        )}
      </LabeledRow>
    );
  }

  const { channel } = current;

  return (
    <LabeledRow
      label="Published post"
      data-testid="deliverable-publication"
      end={
        <>
          <a
            href={current.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-0.5 px-1.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            View post
            <ArrowUpRight className="size-3" />
          </a>
          {interactive && (
            <Popover open={editing} onOpenChange={setEditing}>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Edit ${creatorName}'s publication`}
                  className="-my-2 shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <Pencil className="size-3.5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-80 rounded-xl shadow-lg"
              >
                <PostUrlForm
                  mode="edit"
                  deliverableId={deliverableId}
                  creatorName={creatorName}
                  channels={channels}
                  initialUrl={current.url}
                  initialChannelId={savedChannelId}
                  onSaved={applySaved}
                  onCancel={() => setEditing(false)}
                />
              </PopoverContent>
            </Popover>
          )}
        </>
      }
    >
      <div className="flex items-center gap-2">
        {channel && <PlatformIcon platform={channel.platform} size={14} />}
        <p className="truncate text-sm font-medium">
          {channel ? (
            <>
              <ChannelHandleLink
                platform={channel.platform}
                handle={channel.handle}
                url={channel.url}
              />{" "}
              · {PLATFORM_LABELS[channel.platform]} ·{" "}
              {formatDate(current.publishedAt)}
            </>
          ) : (
            formatDate(current.publishedAt)
          )}
        </p>
      </div>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">
        {shortenUrl(current.url)}
      </p>
    </LabeledRow>
  );
}
