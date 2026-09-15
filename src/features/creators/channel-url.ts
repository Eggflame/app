import type { ChannelPlatform } from "@/generated/prisma/enums";

// Strip an optional leading "@" so callers can write either `@arjancodes` or
// `arjancodes` in the handle field.
function bareHandle(handle: string): string {
  return handle.trim().replace(/^@/, "");
}

// A handle that itself looks like a URL (contains a path separator, a scheme
// colon, or whitespace) can never be turned into a valid channel link. For
// substack specifically, the handle also becomes a DNS subdomain label, so a
// dot (legitimate on other platforms, e.g. instagram's "arjan.codes") isn't
// allowed there either.
function isValidHandle(platform: ChannelPlatform, handle: string): boolean {
  if (/[/:\s]/.test(handle)) return false;
  if (platform === "substack" && handle.includes(".")) return false;
  return true;
}

/**
 * Derive the canonical channel URL from a platform + handle. Returns null when
 * the handle is empty, URL-shaped, or the platform is `other` (no known URL
 * pattern, so the caller should let the user enter a URL manually).
 */
export function buildChannelUrl(
  platform: ChannelPlatform,
  handle: string,
): string | null {
  const h = bareHandle(handle);
  if (!h) return null;
  if (!isValidHandle(platform, h)) return null;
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

/** Whether a typed or pasted value is shaped like a URL, with or without a scheme. */
export function isUrlShaped(value: string): boolean {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  const host = trimmed.split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host);
}

function parseUrl(value: string): URL | null {
  if (!isUrlShaped(value)) return null;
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

const KNOWN_PLATFORMS: Array<Exclude<ChannelPlatform, "other">> = [
  "youtube",
  "instagram",
  "tiktok",
  "twitter",
  "substack",
  "linkedin",
];

function firstPathSegment(pathname: string): string | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment ? decodeURIComponent(segment) : null;
}

// Substack channels can be reached three ways: a subdomain
// ("name.substack.com"), a path under the bare domain ("substack.com/@name"),
// or a path under the "open" reader domain ("open.substack.com/pub/name").
// "www" and "open" are hostname labels, never handles on their own.
function parseSubstackUrl(url: URL): string | null {
  const host = stripWww(url.hostname).toLowerCase();

  if (host === "open.substack.com") {
    const segments = url.pathname.split("/").filter(Boolean);
    const pubIndex = segments.indexOf("pub");
    if (pubIndex === -1 || !segments[pubIndex + 1]) return null;
    return decodeURIComponent(segments[pubIndex + 1]);
  }

  if (host === "substack.com") {
    const segment = firstPathSegment(url.pathname);
    return segment ? segment.replace(/^@/, "") : null;
  }

  const match = host.match(/^([^.]+)\.substack\.com$/);
  if (!match) return null;
  const subdomain = match[1];
  if (subdomain === "www" || subdomain === "open") return null;
  return subdomain;
}

function parseKnownPlatformUrl(
  platform: Exclude<ChannelPlatform, "other">,
  url: URL,
): string | null {
  if (platform === "substack") return parseSubstackUrl(url);

  const host = stripWww(url.hostname).toLowerCase();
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
 * Try every known platform's URL parser against a pasted value and return the
 * first match. Used to detect when a pasted URL belongs to a different
 * platform than the one currently selected in a channel row.
 */
export function detectPlatformFromUrl(
  value: string,
): { platform: Exclude<ChannelPlatform, "other">; handle: string } | null {
  const url = parseUrl(value.trim());
  if (!url) return null;
  for (const platform of KNOWN_PLATFORMS) {
    const handle = parseKnownPlatformUrl(platform, url);
    if (handle) return { platform, handle };
  }
  return null;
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
