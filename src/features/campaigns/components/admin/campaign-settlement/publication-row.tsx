"use client";

import { ArrowUpRight, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { formatDate } from "@/lib/format";
import { LabeledRow } from "./labeled-row";
import { firstValidationMessage } from "./tracked-link";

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
  const [currentChannelId, setCurrentChannelId] = useState(channelId);
  const [url, setUrl] = useState("");
  const [channelDraft, setChannelDraft] = useState("");

  const publish = useAction(adminMarkDeliverablePublishedAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      const channel =
        channels.find((c) => c.id === data.channelId) ??
        current?.channel ??
        null;
      toast.success(
        current ? "Publication updated" : "Deliverable marked as published",
      );
      setCurrent({
        url: data.publishedUrl,
        publishedAt: data.publishedAt,
        channel,
      });
      setCurrentChannelId(data.channelId ?? currentChannelId);
      setUrl("");
    },
    onError: ({ error }) =>
      toast.error(
        error.serverError ??
          firstValidationMessage(error.validationErrors) ??
          "Failed to mark as published",
      ),
  });

  if (!current) {
    if (!interactive) {
      return (
        <LabeledRow
          label="Published post"
          data-testid="deliverable-publication"
        >
          <p className="pt-0.5 text-sm text-muted-foreground">
            Not published yet
          </p>
        </LabeledRow>
      );
    }
    const needsChannel = currentChannelId === null;
    const trimmed = url.trim();
    const canSubmit =
      trimmed !== "" &&
      (!needsChannel || channelDraft !== "") &&
      !publish.isPending;
    return (
      <LabeledRow label="Published post" data-testid="deliverable-publication">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;
            publish.execute({
              deliverableId,
              publishedUrl: trimmed,
              ...(needsChannel ? { channelId: channelDraft } : {}),
            });
          }}
        >
          {needsChannel && (
            <Select value={channelDraft} onValueChange={setChannelDraft}>
              <SelectTrigger aria-label="Channel" className="h-8 w-44 text-xs">
                <SelectValue placeholder="Channel" />
              </SelectTrigger>
              <SelectContent>
                {channels.map((channel) => (
                  <SelectItem key={channel.id} value={channel.id}>
                    <span className="inline-flex items-center gap-2">
                      <PlatformIcon platform={channel.platform} size={14} />
                      {channel.handle}
                      <span className="text-muted-foreground">
                        {PLATFORM_LABELS[channel.platform]}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="Post URL"
            aria-label="Post URL"
            className="h-8 max-w-sm flex-1 text-xs"
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            disabled={!canSubmit}
          >
            {publish.isPending && <Loader2 className="size-3.5 animate-spin" />}
            Mark published
          </Button>
        </form>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Recorded separately from sign-off. Nothing waits on it.
        </p>
      </LabeledRow>
    );
  }

  const { channel } = current;
  const title = channel
    ? `${channel.handle} · ${PLATFORM_LABELS[channel.platform]} · ${formatDate(current.publishedAt)}`
    : formatDate(current.publishedAt);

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
            <InlineEditPopover
              title="Edit post URL"
              ariaLabel={`Edit ${creatorName}'s publication`}
              value={current.url}
              onSave={(publishedUrl) =>
                publish.execute({ deliverableId, publishedUrl })
              }
            />
          )}
        </>
      }
    >
      <div className="flex items-center gap-2">
        {channel && <PlatformIcon platform={channel.platform} size={14} />}
        <p className="truncate text-sm font-medium">{title}</p>
      </div>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">
        {shortenUrl(current.url)}
      </p>
    </LabeledRow>
  );
}
