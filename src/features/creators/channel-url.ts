import type { ChannelPlatform } from "@/generated/prisma/enums";

function withScheme(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/**
 * Whether a typed or pasted value is shaped like a URL: a scheme, or a dotted
 * host with or without a path. A leading "@" always marks a handle, so
 * instagram's "@arjan.codes" stays a handle while "arjancodes.com" is a URL.
 */
export function isUrlShaped(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.startsWith("@")) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  const host = trimmed.split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host);
}

function parseUrl(value: string): URL | null {
  if (!isUrlShaped(value)) return null;
  try {
    return new URL(withScheme(value.trim()));
  } catch {
    return null;
  }
}

function stripWww(hostname: string): string {
  return hostname.replace(/^www\./i, "");
}

function hrefOf(url: URL): string {
  const bare = url.pathname === "/" && !url.search && !url.hash;
  return bare ? url.origin : url.toString();
}

/**
 * The URL a channel links to. A URL-shaped handle is used as-is (with a
 * scheme added when missing); a plain handle gets the platform's URL pattern.
 * Returns null for an empty handle, a handle that can't form a path segment,
 * or a plain handle on `other`, which has no known pattern.
 */
export function buildChannelUrl(
  platform: ChannelPlatform,
  handle: string,
): string | null {
  const url = channelUrlCandidate(platform, handle);
  return url && parseUrl(url)?.hostname ? url : null;
}

function channelUrlCandidate(
  platform: ChannelPlatform,
  handle: string,
): string | null {
  const trimmed = handle.trim();
  if (!trimmed) return null;
  if (isUrlShaped(trimmed)) return withScheme(trimmed);

  const h = trimmed.replace(/^@/, "");
  if (!h || /[/:\s]/.test(h)) return null;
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
  const url = parseUrl(value);
  if (!url) return null;
  for (const platform of KNOWN_PLATFORMS) {
    const handle = parseKnownPlatformUrl(platform, url);
    if (handle) return { platform, handle };
  }
  return null;
}

/**
 * Parse a value pasted or typed into the handle field. A plain handle passes
 * through unchanged. A URL matching the platform's own pattern is reduced to
 * its bare handle. Any other URL (a custom domain, an unknown site) is kept
 * as the link, with its host shown as the handle.
 */
export function parseChannelHandleInput(
  platform: ChannelPlatform,
  value: string,
): { handle: string; url: string | null } {
  const trimmed = value.trim();
  const url = parseUrl(trimmed);
  if (!url) return { handle: trimmed, url: null };

  if (platform !== "other") {
    const handle = parseKnownPlatformUrl(platform, url);
    if (handle) return { handle, url: buildChannelUrl(platform, handle) };
  }

  url.hostname = stripWww(url.hostname);
  return { handle: url.hostname, url: hrefOf(url) };
}

export function channelDisplayHandle(
  platform: ChannelPlatform,
  handle: string,
): string {
  return parseChannelHandleInput(platform, handle).handle.replace(/^@/, "");
}

/**
 * Resolve the URL a channel links to. A URL-shaped handle prefers the stored
 * URL (which keeps the full path) over the handle itself; a plain handle
 * builds the platform URL and only falls back to the stored one for `other`.
 */
function httpUrlOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
    return isHttp && parsed.hostname ? trimmed : null;
  } catch {
    return null;
  }
}

/** A stored channel URL for form defaults: http(s) only, else empty. */
export function safeChannelUrl(value: string | null | undefined): string {
  return httpUrlOrNull(value) ?? "";
}

export function resolveChannelUrl(
  platform: ChannelPlatform,
  handle: string,
  url?: string | null,
): string | null {
  const stored = httpUrlOrNull(url);
  if (isUrlShaped(handle)) return stored || buildChannelUrl(platform, handle);
  return buildChannelUrl(platform, handle) ?? stored;
}
