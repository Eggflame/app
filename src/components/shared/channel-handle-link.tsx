import { resolveChannelUrl } from "@/features/creators/channel-url";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

interface ChannelHandleLinkProps {
  platform: ChannelPlatform;
  handle: string;
  url?: string | null;
  className?: string;
  title?: string;
}

export function ChannelHandleLink({
  platform,
  handle,
  url,
  className,
  title,
}: ChannelHandleLinkProps) {
  const href = resolveChannelUrl(platform, handle, url);
  if (!href) {
    return (
      <span className={className} title={title}>
        {handle}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      className={cn(
        "underline-offset-4 transition-colors hover:text-foreground hover:underline",
        className,
      )}
    >
      {handle}
    </a>
  );
}
