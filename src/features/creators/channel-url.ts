import type { ChannelPlatform } from "@/generated/prisma/enums";

// Strip an optional leading "@" so callers can write either `@arjancodes` or
// `arjancodes` in the handle field.
function bareHandle(handle: string): string {
  return handle.trim().replace(/^@/, "");
}

/**
 * Derive the canonical channel URL from a platform + handle. Returns null when
 * the handle is empty or the platform is `other` (no known URL pattern — the
 * caller should let the user enter a URL manually in that case).
 */
export function buildChannelUrl(
  platform: ChannelPlatform,
  handle: string,
): string | null {
  const h = bareHandle(handle);
  if (!h) return null;
  switch (platform) {
    case "youtube":
      return `https://youtube.com/@${h}`;
    case "instagram":
      return `https://instagram.com/${h}`;
    case "tiktok":
      return `https://tiktok.com/@${h}`;
    case "twitter":
      return `https://x.com/${h}`;
    case "substack":
      return `https://${h}.substack.com`;
    case "linkedin":
      return `https://linkedin.com/in/${h}`;
    case "other":
      return null;
  }
}

function withScheme(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function looksLikeUrl(value: string): boolean {
  if (/^https?:\/\//i.test(value)) return true;
  const host = value.split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host);
}

function parseUrl(value: string): URL | null {
  if (!looksLikeUrl(value)) return null;
  try {
    return new URL(withScheme(value));
  } catch {
    return null;
  }
}

function stripWww(hostname: string): string {
  return hostname.replace(/^www\./i, "");
}

const KNOWN_PLATFORM_HOSTS: Record<
  Exclude<ChannelPlatform, "other" | "substack">,
  string[]
> = {
  youtube: ["youtube.com"],
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
  twitter: ["x.com", "twitter.com"],
  linkedin: ["linkedin.com"],
};

function firstPathSegment(pathname: string): string | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment ? decodeURIComponent(segment) : null;
}

function parseKnownPlatformUrl(
  platform: Exclude<ChannelPlatform, "other">,
  url: URL,
): string | null {
  const host = stripWww(url.hostname).toLowerCase();
  if (platform === "substack") {
    const match = host.match(/^([^.]+)\.substack\.com$/);
    return match ? match[1] : null;
  }
  if (!KNOWN_PLATFORM_HOSTS[platform].includes(host)) return null;
  if (platform === "linkedin") {
    const segments = url.pathname.split("/").filter(Boolean);
    const inIndex = segments.indexOf("in");
    if (inIndex === -1 || !segments[inIndex + 1]) return null;
    return decodeURIComponent(segments[inIndex + 1]);
  }
  return firstPathSegment(url.pathname);
}

/**
 * Parse a value pasted or typed into the handle field. For known platforms,
 * a recognizable channel URL is turned into a bare handle; anything else
 * (including a plain typed handle) passes through unchanged. For `other`, a
 * pasted URL is kept as-is and the host is returned as the display handle.
 */
export function parseChannelHandleInput(
  platform: ChannelPlatform,
  value: string,
): { handle: string; url: string | null } {
  const trimmed = value.trim();
  if (!trimmed) return { handle: trimmed, url: null };

  if (platform === "other") {
    const url = parseUrl(trimmed);
    if (!url) return { handle: trimmed, url: null };
    url.hostname = stripWww(url.hostname);
    return { handle: url.hostname, url: url.toString() };
  }

  const url = parseUrl(trimmed);
  if (!url) return { handle: trimmed, url: null };

  const handle = parseKnownPlatformUrl(platform, url);
  if (!handle) return { handle: trimmed, url: null };

  return { handle, url: buildChannelUrl(platform, handle) };
}

/**
 * Resolve the URL a channel should link to: the canonical URL built from
 * platform + handle when one exists, otherwise a manually stored URL (used
 * by the `other` platform, which has no known URL pattern).
 */
export function resolveChannelUrl(
  platform: ChannelPlatform,
  handle: string,
  url?: string | null,
): string | null {
  return buildChannelUrl(platform, handle) ?? (url || null);
}
