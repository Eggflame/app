"use client";

import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ChannelHandleLink } from "@/components/shared/channel-handle-link";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions";
import { resolveChannelForPostUrl } from "@/features/deliverables/post-url";
import type {
  DeliverablePublication,
  PublicationChannel,
} from "@/features/deliverables/publication";
import { markDeliverablePublishedSchema } from "@/features/deliverables/schema";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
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

function validatePostUrl(value: string): string | null {
  const result =
    markDeliverablePublishedSchema.shape.publishedUrl.safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? null);
}

export function PublicationRow({
  deliverableId,
  creatorName,
  publication,
  channels,
  interactive,
}: {
  deliverableId: string;
  creatorName: string;
  publication: DeliverablePublication | null;
  channels: PublicationChannel[];
  interactive: boolean;
}) {
  const [current, setCurrent] = useState(publication);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [channelDraft, setChannelDraft] = useState("");

  const publish = useAction(adminMarkDeliverablePublishedAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      const channel =
        channels.find((c) => c.id === data.channelId) ??
        current?.channel ??
        null;
      toast.success(current ? "Post URL updated" : "Deliverable published");
      setCurrent({
        url: data.publishedUrl,
        publishedAt: data.publishedAt,
        channel,
      });
      setUrl("");
      setChannelDraft("");
    },
    onError: ({ error }) => {
      const message = firstValidationMessage(error.validationErrors);
      if (message) {
        setUrlError(message);
        return;
      }
      toast.error(error.serverError ?? "Failed to save the post URL");
    },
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
    const trimmed = url.trim();
    const isValid = trimmed !== "" && validatePostUrl(trimmed) === null;
    const resolved = resolveChannelForPostUrl(trimmed, channels);
    const needsChannel = isValid && resolved.channelId === null;
    const canSubmit =
      isValid && (!needsChannel || channelDraft !== "") && !publish.isPending;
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
          <div className="relative max-w-sm flex-1">
            {resolved.platform && (
              <span
                role="img"
                aria-label={PLATFORM_LABELS[resolved.platform]}
                className="pointer-events-none absolute top-1/2 left-2.5 flex -translate-y-1/2"
              >
                <PlatformIcon platform={resolved.platform} size={14} />
              </span>
            )}
            <Input
              type="text"
              inputMode="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setUrlError(null);
              }}
              onBlur={() => {
                if (trimmed !== "") setUrlError(validatePostUrl(trimmed));
              }}
              placeholder="Post URL"
              aria-label={`Post URL for ${creatorName}`}
              aria-invalid={urlError !== null}
              className={cn("h-8 text-xs", resolved.platform && "pl-8")}
            />
          </div>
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
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            disabled={!canSubmit}
          >
            {publish.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Check className="size-3.5" />
            )}
            Save
          </Button>
        </form>
        {urlError ? (
          <FieldError className="mt-1.5 text-xs">{urlError}</FieldError>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Saving the post URL publishes the deliverable.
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
            <InlineEditPopover
              title="Edit post URL"
              ariaLabel={`Edit ${creatorName}'s publication`}
              value={current.url}
              validate={validatePostUrl}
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
