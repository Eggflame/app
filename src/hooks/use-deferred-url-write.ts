import { createSerializer, parseAsString } from "nuqs";
import * as React from "react";

type UrlParams = Record<string, string | null>;

// Safari rate-limits history writes, and Next.js drops a pending navigation on
// replaceState. So writes are debounced, and flushed before a click or Enter
// can start a navigation.
export function useDeferredUrlWrite(delayMs: number) {
  const pendingRef = React.useRef<UrlParams>({});
  const timerRef = React.useRef(0);

  const drop = React.useCallback(() => {
    window.clearTimeout(timerRef.current);
    pendingRef.current = {};
  }, []);

  const flush = React.useCallback(() => {
    const params = pendingRef.current;
    drop();
    const serialize = createSerializer(
      Object.fromEntries(
        Object.keys(params).map((key) => [key, parseAsString]),
      ),
    );
    const { pathname, search, hash } = window.location;
    const current = pathname + search;
    const next = serialize(current, params);
    if (next !== current) {
      window.history.replaceState(null, "", next + hash);
    }
  }, [drop]);

  React.useEffect(() => {
    const flushOnEnter = (event: KeyboardEvent) => {
      if (event.key === "Enter") flush();
    };
    window.addEventListener("click", flush, true);
    window.addEventListener("keydown", flushOnEnter, true);
    window.addEventListener("popstate", drop);
    return () => {
      window.removeEventListener("click", flush, true);
      window.removeEventListener("keydown", flushOnEnter, true);
      window.removeEventListener("popstate", drop);
      drop();
    };
  }, [flush, drop]);

  return React.useCallback(
    (params: UrlParams) => {
      Object.assign(pendingRef.current, params);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, delayMs);
    },
    [flush, delayMs],
  );
}
