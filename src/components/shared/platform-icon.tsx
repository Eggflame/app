import { Globe } from "lucide-react";
import type * as React from "react";
import FacebookIcon from "@/components/shared/icons/facebook.svg";
import InstagramIcon from "@/components/shared/icons/instagram.svg";
import LinkedInIcon from "@/components/shared/icons/linkedin.svg";
import SubstackIcon from "@/components/shared/icons/substack.svg";
import TikTokIcon from "@/components/shared/icons/tiktok.svg";
import XIcon from "@/components/shared/icons/x.svg";
import YouTubeIcon from "@/components/shared/icons/youtube.svg";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

// SVGs in this project are loaded via @svgr/webpack, so each import resolves
// to a React component (not a StaticImageData URL).
type SvgComponent = React.ComponentType<React.SVGProps<SVGSVGElement>>;

const PLATFORM_ICONS: Partial<Record<ChannelPlatform, SvgComponent>> = {
  youtube: YouTubeIcon,
  instagram: InstagramIcon,
  tiktok: TikTokIcon,
  twitter: XIcon,
  substack: SubstackIcon,
  linkedin: LinkedInIcon,
};

// Schema enum value `twitter` is rendered as `X` in UI; everything else maps 1:1.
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

// Example URLs by platform — used as input placeholders to hint at the
// expected format. Not used for validation.
export const PLATFORM_URL_PLACEHOLDERS: Record<ChannelPlatform, string> = {
  youtube: "youtube.com/@handle",
  instagram: "instagram.com/handle",
  tiktok: "tiktok.com/@handle",
  twitter: "x.com/handle",
  substack: "handle.substack.com",
  linkedin: "linkedin.com/in/handle",
  other: "https://",
};

// Re-export Facebook even though it's not in the schema enum. Keeps callers
// from re-importing the raw SVG.
export const FacebookPlatformIcon = FacebookIcon;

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
      className={cn("inline-block shrink-0 fill-muted-foreground", className)}
      aria-hidden
    />
  );
}
