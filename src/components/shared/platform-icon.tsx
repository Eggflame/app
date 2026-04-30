import { Globe } from "lucide-react";
import Image from "next/image";
import facebookIcon from "@/components/shared/icons/facebook.svg";
import instagramIcon from "@/components/shared/icons/instagram.svg";
import linkedinIcon from "@/components/shared/icons/linkedin.svg";
import substackIcon from "@/components/shared/icons/substack.svg";
import tiktokIcon from "@/components/shared/icons/tiktok.svg";
import xIcon from "@/components/shared/icons/x.svg";
import youtubeIcon from "@/components/shared/icons/youtube.svg";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

const PLATFORM_ICONS: Partial<
  Record<ChannelPlatform, { src: typeof xIcon; alt: string }>
> = {
  youtube: { src: youtubeIcon, alt: "YouTube" },
  instagram: { src: instagramIcon, alt: "Instagram" },
  tiktok: { src: tiktokIcon, alt: "TikTok" },
  twitter: { src: xIcon, alt: "X" },
  substack: { src: substackIcon, alt: "Substack" },
  linkedin: { src: linkedinIcon, alt: "LinkedIn" },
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

// Icons present in src/components/shared/icons/ but not in the schema enum,
// kept here so callers can reference them without re-importing.
export const facebookPlatformIcon = facebookIcon;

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
  const icon = PLATFORM_ICONS[platform];
  if (!icon) {
    return (
      <Globe
        className={cn("text-muted-foreground", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <Image
      src={icon.src}
      alt={icon.alt}
      width={size}
      height={size}
      className={cn("inline-block", className)}
    />
  );
}
