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
import {
  detectPlatformFromPostUrl,
  formatPostUrlText,
} from "@/features/deliverables/post-url";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { formatDate } from "@/lib/format";
import { LabeledRow } from "./labeled-row";
import { PostUrlForm, type SavedPublication } from "./post-url-form";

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
  const platform = detectPlatformFromPostUrl(current.url) ?? channel?.platform;

  return (
    <LabeledRow
      label="Published post"
      data-testid="deliverable-publication"
      end={
        interactive && (
          <div className="flex w-[4.75rem] justify-start">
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
          </div>
        )
      }
    >
      <a
        href={current.url}
        target="_blank"
        rel="noreferrer"
        className="text-[15px] font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline"
      >
        {formatPostUrlText(current.url)}
        <ArrowUpRight className="ml-0.5 inline size-3.5 align-[-2px] text-muted-foreground" />
      </a>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
        {channel && platform && (
          <span className="flex items-center gap-1.5">
            <span
              role="img"
              aria-label={PLATFORM_LABELS[platform]}
              className="flex"
            >
              <PlatformIcon platform={platform} size={14} />
            </span>
            <ChannelHandleLink
              platform={channel.platform}
              handle={channel.handle}
              url={channel.url}
            />
          </span>
        )}
        <span className="whitespace-nowrap">
          {channel && (
            <span aria-hidden className="mr-2">
              ·
            </span>
          )}
          Published {formatDate(current.publishedAt)}
        </span>
      </p>
    </LabeledRow>
  );
}
