export type BotReason = "method" | "ua" | "sec-fetch";

const GENERIC_BOT_PATTERN = /(?<!cu)bots?(?:\b|_)/;

const UA_BLOCKLIST = [
  "crawl",
  "spider",
  "preview",
  "headlesschrome",
  "phantomjs",
  "curl/",
  "wget",
  "python-requests",
  "python-urllib",
  "go-http-client",
  "libwww",
  "facebookexternalhit",
  "meta-external",
  "whatsapp/",
  "googleimageproxy",
  "google-safety",
  "bingpreview",
  "barracuda",
];

export function classifyRequest(
  method: string,
  headers: Headers,
): BotReason | null {
  if (method !== "GET") return "method";
  if (isBlocklistedUserAgent(headers.get("user-agent") ?? "")) return "ua";
  if (!hasSecFetchHeaders(headers)) return "sec-fetch";
  return null;
}

function isBlocklistedUserAgent(userAgent: string): boolean {
  const lowered = userAgent.toLowerCase();
  return (
    GENERIC_BOT_PATTERN.test(lowered) ||
    UA_BLOCKLIST.some((marker) => lowered.includes(marker))
  );
}

function hasSecFetchHeaders(headers: Headers): boolean {
  for (const name of headers.keys()) {
    if (name.startsWith("sec-fetch-")) return true;
  }
  return false;
}
