"use client";

import { ArrowUpRight, Pencil } from "lucide-react";
import { useState } from "react";
import { ChannelHandleLink } from "@/components/shared/channel-handle-link";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { postLinkLabel } from "@/features/deliverables/post-url";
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
  const post = postLinkLabel(current.url);

  return (
    <LabeledRow label="Published post" data-testid="deliverable-publication">
      <div className="flex items-center gap-1">
        <a
          href={current.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 items-center gap-1 text-sm font-medium text-link"
        >
          {post.platform && <PlatformIcon platform={post.platform} size={14} />}
          <span className="min-w-0 truncate">{post.label}</span>
          <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
        </a>
        {interactive && (
          <Popover open={editing} onOpenChange={setEditing}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit ${creatorName}'s publication`}
                className="-my-1.5 shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Pencil className="size-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 rounded-xl shadow-lg">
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
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-small text-muted-foreground">
        {channel && (
          <>
            <ChannelHandleLink
              platform={channel.platform}
              handle={channel.handle}
              url={channel.url}
              logo={post.platform !== channel.platform}
            />
            <span aria-hidden>·</span>
          </>
        )}
        <span className="shrink-0">
          Published {formatDate(current.publishedAt)}
        </span>
      </div>
    </LabeledRow>
  );
}
