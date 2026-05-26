export const APP_NAME = "Eggflame";

export const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

export function requireAppUrl(): string {
  if (!appUrl) {
    throw new Error("NEXT_PUBLIC_APP_URL is not configured");
  }
  return appUrl;
}

export const LOCALE_COOKIE_NAME = "locale";
export const DEFAULT_LOCALE = "en-US";
