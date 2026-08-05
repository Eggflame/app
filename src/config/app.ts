export const APP_NAME = "Eggflame";

export const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

export function requireAppUrl(): string {
  if (!appUrl) {
    throw new Error("NEXT_PUBLIC_APP_URL is not configured");
  }
  return appUrl;
}

/**
 * Origin the tracked short links are served from (`https://go.eggflame.com` in
 * production). Read at call time, never baked into a constant, so the same
 * build can be pointed at a different origin per environment.
 */
export function requireShortLinkBaseUrl(): string {
  const base = process.env.SHORT_LINK_BASE_URL;
  if (!base) {
    throw new Error("SHORT_LINK_BASE_URL is not configured");
  }
  return base.replace(/\/+$/, "");
}

export const LOCALE_COOKIE_NAME = "locale";
export const DEFAULT_LOCALE = "en-US";

export const TIMEZONE_COOKIE_NAME = "tz";
export const DEFAULT_TIMEZONE = "UTC";
