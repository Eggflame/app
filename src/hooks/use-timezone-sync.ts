import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";

/**
 * Writes the browser's IANA timezone to the `tz` cookie so server components
 * can render times in the user's zone. Refreshes once when the cookie is
 * missing or stale; `current` is the server-seen value, which gates the
 * refresh so it can't loop.
 */
export function useTimezoneSync(current: string | null): void {
  const router = useRouter();

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === current) return;

    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every supported browser (#886)
    document.cookie = `${TIMEZONE_COOKIE_NAME}=${encodeURIComponent(tz)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  }, [current, router]);
}
