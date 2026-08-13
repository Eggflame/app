"use client";

import * as React from "react";

const CONFIRM_MESSAGE =
  "You have unsaved changes. Leave this page and discard them?";

/**
 * Decides whether a clicked link navigates away in-app and therefore needs a
 * dirty-form confirmation. Cross-origin links trigger a full page load, which
 * the `beforeunload` guard already covers.
 */
export function isGuardedLinkClick(
  anchor: { href: string; target: string | null },
  currentHref: string,
): boolean {
  if (anchor.target === "_blank") return false;

  let next: URL;
  let current: URL;
  try {
    current = new URL(currentHref);
    next = new URL(anchor.href, current);
  } catch {
    return false;
  }

  if (next.origin !== current.origin) return false;
  const samePage =
    next.pathname === current.pathname && next.search === current.search;
  return !samePage;
}

/**
 * Warns before leaving the page when `isDirty` is true. Covers browser-level
 * navigation via `beforeunload` and in-app link clicks via a capture-phase
 * listener (Next `Link` skips navigation when the click's default is
 * prevented). Callers owning programmatic navigation must still call the
 * returned `confirmNavigation()` before `router.push`.
 */
export function useDirtyGuard(isDirty: boolean) {
  const isDirtyRef = React.useRef(isDirty);
  React.useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  React.useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirtyRef.current) return;
      e.preventDefault();
      // Modern browsers ignore the returned string but require the assignment.
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  React.useEffect(() => {
    function handleLinkClick(e: MouseEvent) {
      if (!isDirtyRef.current || e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const anchor = (e.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (
        !isGuardedLinkClick(
          { href: anchor.href, target: anchor.getAttribute("target") },
          window.location.href,
        )
      ) {
        return;
      }
      if (!window.confirm(CONFIRM_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    document.addEventListener("click", handleLinkClick, true);
    return () => document.removeEventListener("click", handleLinkClick, true);
  }, []);

  /** Returns true when it is safe to navigate; false when the user cancelled. */
  const confirmNavigation = React.useCallback((): boolean => {
    if (!isDirtyRef.current) return true;
    // We deliberately use a synchronous browser confirm here so the hook stays
    // framework-agnostic. Pages that want a styled AlertDialog should manage it
    // themselves and skip this helper.
    return window.confirm(CONFIRM_MESSAGE);
  }, []);

  return { confirmNavigation };
}
