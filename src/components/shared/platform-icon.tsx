import { Globe } from "lucide-react";
import type * as React from "react";
import InstagramIcon from "@/components/shared/icons/instagram.svg";
import LinkedInIcon from "@/components/shared/icons/linkedin.svg";
import SubstackIcon from "@/components/shared/icons/substack.svg";
import TikTokIcon from "@/components/shared/icons/tiktok.svg";
import XIcon from "@/components/shared/icons/x.svg";
import YouTubeIcon from "@/components/shared/icons/youtube.svg";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

type SvgComponent = React.ComponentType<React.SVGProps<SVGSVGElement>>;

const PLATFORM_ICONS: Partial<Record<ChannelPlatform, SvgComponent>> = {
  youtube: YouTubeIcon,
  instagram: InstagramIcon,
  tiktok: TikTokIcon,
  twitter: XIcon,
  substack: SubstackIcon,
  linkedin: LinkedInIcon,
};

const PLATFORM_FILLS: Partial<Record<ChannelPlatform, string>> = {
  youtube: "fill-logo-youtube",
  instagram: "fill-logo-instagram",
  substack: "fill-logo-substack",
  linkedin: "fill-logo-linkedin",
};

export const PLATFORM_LABELS: Record<ChannelPlatform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  twitter: "X",
  substack: "Substack",
  linkedin: "LinkedIn",
  other: "Other",
};

export const PLATFORM_OPTIONS: ChannelPlatform[] = [
  "youtube",
  "instagram",
  "tiktok",
  "twitter",
  "substack",
  "linkedin",
  "other",
];

export const PLATFORM_URL_PLACEHOLDERS: Record<ChannelPlatform, string> = {
  youtube: "youtube.com/@handle",
  instagram: "instagram.com/handle",
  tiktok: "tiktok.com/@handle",
  twitter: "x.com/handle",
  substack: "handle.substack.com",
  linkedin: "linkedin.com/in/handle",
  other: "https://",
};

interface PlatformIconProps {
  platform: ChannelPlatform;
  className?: string;
  size?: number;
}

export function PlatformIcon({
  platform,
  className,
  size = 16,
}: PlatformIconProps) {
  const Icon = PLATFORM_ICONS[platform];
  if (!Icon) {
    return (
      <Globe
        className={cn("text-muted-foreground", className)}
        style={{ width: size, height: size }}
        aria-hidden
      />
    );
  }
  return (
    <Icon
      width={size}
      height={size}
      className={cn(
        "inline-block shrink-0",
        PLATFORM_FILLS[platform] ?? "fill-current",
        className,
      )}
      aria-hidden
    />
  );
}

export function PlatformLabel({
  platform,
  className,
}: {
  platform: ChannelPlatform;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 align-bottom", className)}
    >
      <PlatformIcon platform={platform} size={14} />
      {PLATFORM_LABELS[platform]}
    </span>
  );
}
