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

interface ChannelHandleProps {
  platform: ChannelPlatform;
  handle: string;
  className?: string;
  logo?: boolean;
}

const LAYOUT = "inline-flex min-w-0 max-w-full items-center gap-1 align-bottom";

function HandleContent({
  platform,
  text,
  logo,
}: {
  platform: ChannelPlatform;
  text: string;
  logo: boolean;
}) {
  return (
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
}

export function ChannelHandle({
  platform,
  handle,
  className,
  logo = true,
}: ChannelHandleProps) {
  const text = channelDisplayHandle(platform, handle);
  return (
    <span className={cn(LAYOUT, className)} title={text}>
      <HandleContent platform={platform} text={text} logo={logo} />
    </span>
  );
}

export function ChannelHandleLink({
  url,
  ...props
}: ChannelHandleProps & { url?: string | null }) {
  const href = resolveChannelUrl(props.platform, props.handle, url);
  if (!href) return <ChannelHandle {...props} />;
  const text = channelDisplayHandle(props.platform, props.handle);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={text}
      className={cn(
        "text-link transition-colors hover:text-foreground",
        LAYOUT,
        props.className,
      )}
    >
      <HandleContent
        platform={props.platform}
        text={text}
        logo={props.logo ?? true}
      />
    </a>
  );
}
