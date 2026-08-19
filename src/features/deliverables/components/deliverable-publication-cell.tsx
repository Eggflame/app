"use client";

import { ArrowUpRight, Pencil, Video } from "lucide-react";
import { MediaRow } from "@/components/shared/media-row";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { formatDate } from "@/lib/format";
import { MarkPublishedDialog } from "./mark-published-dialog";

function shortenUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host.replace(/^www\./, "")}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}

interface DeliverablePublicationCellProps {
  deliverableId: string;
  creatorName: string;
  publication: DeliverablePublication | null;
  channels: PublicationChannel[];
  channelId: string | null;
  interactive: boolean;
}

export function DeliverablePublicationCell({
  deliverableId,
  creatorName,
  publication,
  channels,
  channelId,
  interactive,
}: DeliverablePublicationCellProps) {
  const dialog = (children: React.ReactNode) => (
    <MarkPublishedDialog
      deliverableId={deliverableId}
      creatorName={creatorName}
      channels={channels}
      currentChannelId={channelId}
      currentUrl={publication?.url ?? null}
    >
      {children}
    </MarkPublishedDialog>
  );

  if (!publication) {
    return (
      <MediaRow
        icon={<Video className="size-4" />}
        data-testid="deliverable-publication"
        end={
          interactive &&
          dialog(
            <Button variant="ghost" size="sm">
              Mark published
            </Button>,
          )
        }
      >
        <p className="truncate text-[13.5px] text-muted-foreground">
          Not published yet
        </p>
      </MediaRow>
    );
  }

  const { channel } = publication;
  const title = channel
    ? `${channel.handle} · ${PLATFORM_LABELS[channel.platform]} · ${formatDate(publication.publishedAt)}`
    : formatDate(publication.publishedAt);

  return (
    <MediaRow
      icon={
        channel ? (
          <PlatformIcon platform={channel.platform} size={16} />
        ) : (
          <Video className="size-4" />
        )
      }
      data-testid="deliverable-publication"
      end={
        <>
          <a
            href={publication.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-0.5 px-1.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            View post
            <ArrowUpRight className="size-3" />
          </a>
          {interactive &&
            dialog(
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit ${creatorName}'s publication`}
                className="text-muted-foreground hover:text-foreground"
              >
                <Pencil className="size-3.5" />
              </Button>,
            )}
        </>
      }
    >
      <p className="truncate text-[13.5px] font-medium">{title}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">
        {shortenUrl(publication.url)}
      </p>
    </MediaRow>
  );
}
