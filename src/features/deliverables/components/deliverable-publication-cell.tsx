"use client";

import { ArrowUpRight, Link2, Pencil } from "lucide-react";
import { PlatformIcon } from "@/components/shared/platform-icon";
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
      <div
        className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
        data-testid="deliverable-publication"
      >
        <span>Not published</span>
        {interactive &&
          dialog(
            <Button
              variant="ghost"
              size="sm"
              className="h-5 gap-1 px-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Link2 className="size-3" />
              Mark published
            </Button>,
          )}
      </div>
    );
  }

  return (
    <div
      className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      data-testid="deliverable-publication"
    >
      {publication.channel && (
        <PlatformIcon platform={publication.channel.platform} size={12} />
      )}
      <a
        href={publication.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-w-0 items-center gap-0.5 truncate underline-offset-4 hover:text-foreground hover:underline"
      >
        <span className="truncate">{shortenUrl(publication.url)}</span>
        <ArrowUpRight className="size-3 shrink-0" />
      </a>
      {publication.channel && (
        <>
          <span aria-hidden>·</span>
          <span className="truncate">{publication.channel.handle}</span>
        </>
      )}
      <span aria-hidden>·</span>
      <span className="shrink-0">{formatDate(publication.publishedAt)}</span>
      {interactive &&
        dialog(
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${creatorName}'s publication`}
            className="shrink-0 text-muted-foreground/60 hover:text-foreground"
          >
            <Pencil className="size-3" />
          </Button>,
        )}
    </div>
  );
}
