"use client";

import { type CSSProperties, type KeyboardEvent, useRef } from "react";
import { ChannelHandle } from "@/components/shared/channel-handle-link";
import { Placeholder } from "@/components/shared/placeholder";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import type { TableCreator } from "@/features/campaigns/table-creators";
import { cn, getInitials } from "@/lib/utils";

const MAX_AVATARS = 3;
const TINT_COUNT = 8;

const STACKED_AVATAR =
  "h-7 min-w-7 ring-2 ring-(--row-bg) transition-shadow duration-100";

function tintOf(id: string): string {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return `var(--chart-series-${(sum % TINT_COUNT) + 1})`;
}

function CreatorAvatar({
  creator,
  stacked = false,
}: {
  creator: TableCreator;
  stacked?: boolean;
}) {
  return (
    <Avatar className={stacked ? cn("w-7", STACKED_AVATAR) : undefined}>
      {creator.image && <AvatarImage src={creator.image} alt="" />}
      <AvatarFallback
        style={{ "--tint": tintOf(creator.id) } as CSSProperties}
        className={cn(
          "bg-[color-mix(in_oklab,var(--tint)_22%,var(--card))] font-semibold text-foreground ring-1 ring-inset ring-[color-mix(in_oklab,var(--tint)_55%,transparent)]",
          stacked ? "text-micro" : "text-xs",
        )}
      >
        {getInitials(creator.name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function CreatorsCell({ creators }: { creators: TableCreator[] }) {
  const card = useRef<HTMLDivElement>(null);
  if (creators.length === 0) return <Placeholder tone="muted" />;
  const shown = creators.slice(0, MAX_AVATARS);
  const rest = creators.length - shown.length;
  function scrollCard(event: KeyboardEvent) {
    const step = { ArrowDown: 48, ArrowUp: -48 }[event.key];
    if (!step) return;
    event.preventDefault();
    card.current?.scrollBy({ top: step });
  }
  return (
    <HoverCard openDelay={150} closeDelay={100}>
      <HoverCardTrigger asChild>
        <span
          role="img"
          aria-label={creators.map((creator) => creator.name).join(", ")}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the card opens on focus, and a button here would swallow the row click (#886)
          tabIndex={0}
          onKeyDown={scrollCard}
          className="inline-flex items-center -space-x-1 rounded-full align-middle outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {shown.map((creator) => (
            <CreatorAvatar key={creator.id} creator={creator} stacked />
          ))}
          {rest > 0 && (
            <span
              className={cn(
                "relative flex items-center justify-center rounded-full border border-input bg-secondary px-1 text-micro font-semibold tabular-nums text-foreground",
                STACKED_AVATAR,
              )}
            >
              +{rest}
            </span>
          )}
        </span>
      </HoverCardTrigger>
      <HoverCardContent
        ref={card}
        className="max-h-[min(20rem,var(--radix-hover-card-content-available-height))] overflow-y-auto"
        onClick={(event) => event.stopPropagation()}
      >
        <ul className="flex flex-col gap-3">
          {creators.map((creator) => (
            <li key={creator.id} className="flex min-w-0 items-start gap-2.5">
              <CreatorAvatar creator={creator} />
              <div className="min-w-0 flex-1">
                <div
                  className="truncate font-medium text-foreground"
                  title={creator.name}
                >
                  {creator.name}
                </div>
                {creator.channels.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {creator.channels.map((channel) => (
                      <ChannelHandle
                        key={channel.id}
                        platform={channel.platform}
                        handle={channel.handle}
                      />
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </HoverCardContent>
    </HoverCard>
  );
}
