"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/**
 * Mirrors the selected `<Tabs>` value to `?tab=…`. Reloading or sharing the URL
 * preserves the active tab. Uses `router.replace`, so back/forward isn't
 * polluted with tab toggles. If `?tab=` is missing or not in `validTabs`,
 * falls back to `defaultTab` without rewriting the URL.
 */
export function useTabsUrlState(defaultTab: string, validTabs: string[]) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const param = searchParams.get("tab");
  const value = param && validTabs.includes(param) ? param : defaultTab;

  const onValueChange = useCallback(
    (next: string) => {
      const params = new URLSearchParams(searchParams);
      if (next === defaultTab) {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      const query = params.toString();
      router.replace(query ? `?${query}` : "?", { scroll: false });
    },
    [router, searchParams, defaultTab],
  );

  return { value, onValueChange };
}
