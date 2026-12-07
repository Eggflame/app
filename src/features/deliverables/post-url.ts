import type { ChannelPlatform } from "@/generated/prisma/enums";

const POST_HOSTS: Record<string, ChannelPlatform> = {
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "instagram.com": "instagram",
  "tiktok.com": "tiktok",
  "x.com": "twitter",
  "twitter.com": "twitter",
  "linkedin.com": "linkedin",
  "substack.com": "substack",
};

export function detectPlatformFromPostUrl(url: string): ChannelPlatform | null {
  let hostname: string;
  try {
    hostname = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  const host = hostname.replace(/^(www|m)\./, "");
  if (host.endsWith(".substack.com")) return "substack";
  return POST_HOSTS[host] ?? null;
}

export function resolveChannelForPostUrl(
  url: string,
  channels: { id: string; platform: ChannelPlatform }[],
): { platform: ChannelPlatform | null; channelId: string | null } {
  const platform = detectPlatformFromPostUrl(url);
  if (!platform) return { platform: null, channelId: null };
  const matches = channels.filter((channel) => channel.platform === platform);
  const [only] = matches;
  return {
    platform,
    channelId: matches.length === 1 && only ? only.id : null,
  };
}

const POST_KINDS: Partial<Record<ChannelPlatform, string>> = {
  youtube: "YouTube video",
  instagram: "Instagram post",
  tiktok: "TikTok video",
  twitter: "X post",
  linkedin: "LinkedIn post",
  substack: "Substack post",
};

export function postLinkLabel(url: string): {
  platform: ChannelPlatform | null;
  label: string;
} {
  const platform = detectPlatformFromPostUrl(url);
  const kind = platform && POST_KINDS[platform];
  if (!platform || !kind) return { platform: null, label: "View post" };
  const { hostname, pathname } = new URL(url.trim());
  const [first, second] = pathname.split("/").filter(Boolean);
  const host = hostname.toLowerCase().replace(/^(www|m)\./, "");
  const subdomain = host.match(/^([^.]+)\.substack\.com$/)?.[1];
  const atName = first?.startsWith("@") ? first.slice(1) : null;
  let handle = atName;
  if (platform === "substack") {
    if (host !== "substack.com") {
      handle = subdomain && subdomain !== "open" ? subdomain : null;
    }
  } else if (platform === "twitter") {
    handle = second === "status" && first !== "i" ? first : null;
  }
  return {
    platform,
    label: handle ? `${handle} · ${kind}` : kind,
  };
}
