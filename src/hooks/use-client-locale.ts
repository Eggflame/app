import { useEffect, useState } from "react";
import { DEFAULT_LOCALE, LOCALE_COOKIE_NAME } from "@/config/app";

function readLocaleCookie(): string {
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${LOCALE_COOKIE_NAME}=([^;]*)`),
  );
  return match ? decodeURIComponent(match[1]) : DEFAULT_LOCALE;
}

/**
 * Resolves the user's locale for client components that have no server prop
 * to thread it through (e.g. table cell renderers in "use client" column
 * files). Falls through to an explicit `locale` immediately when given.
 * Otherwise starts at `DEFAULT_LOCALE` (matching the server's first-paint
 * value) and corrects to the `locale` cookie after mount, so the initial
 * client render matches SSR and no hydration warning fires.
 */
export function useClientLocale(locale?: string): string {
  const [detected, setDetected] = useState(DEFAULT_LOCALE);

  useEffect(() => {
    if (locale) return;
    const cookieLocale = readLocaleCookie();
    setDetected((current) =>
      current === cookieLocale ? current : cookieLocale,
    );
  }, [locale]);

  return locale ?? detected;
}
