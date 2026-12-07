"use client";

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

const STACK_RING = "ring-2 ring-background";

function CreatorAvatar({
  creator,
  size,
  className,
}: {
  creator: TableCreator;
  size: "sm" | "default";
  className?: string;
}) {
  return (
    <Avatar size={size} className={className}>
      {creator.image && <AvatarImage src={creator.image} alt="" />}
      <AvatarFallback
        className={cn(
          "bg-secondary font-semibold text-foreground",
          size === "sm" ? "text-micro" : "text-xs",
        )}
      >
        {getInitials(creator.name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function CreatorsCell({ creators }: { creators: TableCreator[] }) {
  if (creators.length === 0) return <Placeholder tone="muted" />;
  const shown = creators.slice(0, MAX_AVATARS);
  const rest = creators.length - shown.length;
  return (
    <HoverCard openDelay={150} closeDelay={100}>
      <HoverCardTrigger asChild>
        <span
          role="img"
          aria-label={creators.map((creator) => creator.name).join(", ")}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the card opens on focus, and a button here would swallow the row click
          tabIndex={0}
          className="inline-flex items-center -space-x-1.5 rounded-full align-middle outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {shown.map((creator) => (
            <CreatorAvatar
              key={creator.id}
              creator={creator}
              size="sm"
              className={STACK_RING}
            />
          ))}
          {rest > 0 && (
            <span
              className={cn(
                "relative flex h-6 min-w-6 items-center justify-center rounded-full bg-muted px-1 text-micro font-semibold tabular-nums text-muted-foreground",
                STACK_RING,
              )}
            >
              +{rest}
            </span>
          )}
        </span>
      </HoverCardTrigger>
      <HoverCardContent onClick={(event) => event.stopPropagation()}>
        <ul className="flex flex-col gap-3">
          {creators.map((creator) => (
            <li key={creator.id} className="flex min-w-0 items-start gap-2.5">
              <CreatorAvatar creator={creator} size="default" />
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
                        key={channel.platform + channel.handle}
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
