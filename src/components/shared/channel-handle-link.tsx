import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import {
  channelDisplayHandle,
  resolveChannelUrl,
} from "@/features/creators/channel-url";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

interface ChannelHandleLinkProps {
  platform: ChannelPlatform;
  handle: string;
  url?: string | null;
  className?: string;
  logo?: boolean;
}

export function ChannelHandleLink({
  platform,
  handle,
  url,
  className,
  logo = true,
}: ChannelHandleLinkProps) {
  const href = resolveChannelUrl(platform, handle, url);
  const text = channelDisplayHandle(platform, handle);
  const layout = cn(
    "inline-flex min-w-0 max-w-full items-center gap-1 align-bottom",
    className,
  );
  const content = (
    <>
      {logo && (
        <>
          <PlatformIcon platform={platform} size={14} />
          <span className="sr-only">{`${PLATFORM_LABELS[platform]} `}</span>
        </>
      )}
      <span className="truncate">{text}</span>
    </>
  );
  if (!href) {
    return (
      <span className={layout} title={text}>
        {content}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={text}
      className={cn(
        "text-link transition-colors hover:text-foreground",
        layout,
      )}
    >
      {content}
    </a>
  );
}
