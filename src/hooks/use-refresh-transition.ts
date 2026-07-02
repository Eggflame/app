"use client";

import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

/**
 * Wraps `router.refresh()` in a React transition so an action can keep its
 * pending state until the refreshed server UI actually renders, instead of
 * dropping it the instant the mutation resolves (which makes buttons un-spin
 * seconds before the page updates).
 *
 * Usage: call `refresh()` in the action's `onSuccess`, and treat
 * `action.isPending || isRefreshing` as the button's pending flag.
 */
export function useRefreshTransition() {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const refresh = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);
  return { refresh, isRefreshing };
}
