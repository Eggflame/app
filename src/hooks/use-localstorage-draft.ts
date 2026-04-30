"use client";

import * as React from "react";
import { useDebouncedCallback } from "@/hooks/use-debounced-callback";

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface DraftEnvelope<T> {
  savedAt: number;
  value: T;
}

interface UseLocalStorageDraftOptions<T> {
  key: string;
  enabled?: boolean;
  debounceMs?: number;
  onRestore?: (value: T, savedAt: number) => void;
}

interface UseLocalStorageDraftReturn<T> {
  /** Read & hydrate once. Returns the restored value (and timestamp) or null. */
  restore: () => { value: T; savedAt: number } | null;
  /** Debounced write. Call from form watch. */
  save: (value: T) => void;
  /** Drop the persisted draft. Call on successful submit or explicit discard. */
  clear: () => void;
}

export function useLocalStorageDraft<T>({
  key,
  enabled = true,
  debounceMs = 500,
}: UseLocalStorageDraftOptions<T>): UseLocalStorageDraftReturn<T> {
  const writeNow = React.useCallback(
    (value: T) => {
      if (!enabled || typeof window === "undefined") return;
      try {
        const envelope: DraftEnvelope<T> = { savedAt: Date.now(), value };
        window.localStorage.setItem(key, JSON.stringify(envelope));
      } catch {
        // localStorage is best-effort; quota / private mode failures are silent.
      }
    },
    [key, enabled],
  );

  const save = useDebouncedCallback(writeNow, debounceMs);

  const clear = React.useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }, [key]);

  const restore = React.useCallback((): {
    value: T;
    savedAt: number;
  } | null => {
    if (!enabled || typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DraftEnvelope<T>;
      if (
        !parsed ||
        typeof parsed.savedAt !== "number" ||
        Date.now() - parsed.savedAt > TTL_MS
      ) {
        window.localStorage.removeItem(key);
        return null;
      }
      return { value: parsed.value, savedAt: parsed.savedAt };
    } catch {
      return null;
    }
  }, [key, enabled]);

  return { restore, save, clear };
}
