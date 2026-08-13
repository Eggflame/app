"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useCallback, useEffect } from "react";

/**
 * Mirrors the selected `<Tabs>` value to `?tab=…` via nuqs (shallow + replace),
 * so switching tabs avoids server-segment re-renders and doesn't pollute history.
 */
export function useTabsUrlState(defaultTab: string, validTabs: string[]) {
  const [param, setParam] = useQueryState(
    "tab",
    parseAsString.withOptions({ history: "replace", shallow: true }),
  );

  const value = param && validTabs.includes(param) ? param : defaultTab;

  const isInvalidParam = param !== null && !validTabs.includes(param);
  useEffect(() => {
    if (isInvalidParam) setParam(null);
  }, [isInvalidParam, setParam]);

  const onValueChange = useCallback(
    (next: string) => {
      setParam(next === defaultTab ? null : next);
    },
    [setParam, defaultTab],
  );

  return { value, onValueChange };
}
