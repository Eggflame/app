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

export function formatPostUrlText(url: string): string {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.host.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${host}${path}${parsed.search}${parsed.hash}`;
  } catch {
    return url;
  }
}
