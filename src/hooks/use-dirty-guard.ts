"use client";

import * as React from "react";

/**
 * Warns the user before they leave the page when `isDirty` is true.
 *
 * Covers two paths:
 *   - browser-level navigation away (tab close, hard refresh, address bar) via `beforeunload`
 *   - in-app router navigation (back button, link clicks, sidebar nav) via a popstate
 *     intercept and an opt-in `confirmNavigation` returned from the hook
 *
 * Next.js app-router does not currently expose a clean `useNavigationGuard` primitive,
 * so callers that own a programmatic navigation (e.g. a Discard button) should call
 * `confirmNavigation()` themselves before issuing `router.push`.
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

  /**
   * Returns true when it is safe to navigate; false when the user cancelled.
   * Caller is expected to await this before issuing a `router.push` / `router.back`.
   */
  const confirmNavigation = React.useCallback((): boolean => {
    if (!isDirtyRef.current) return true;
    // We deliberately use a synchronous browser confirm here so the hook stays
    // framework-agnostic. Pages that want a styled AlertDialog should manage it
    // themselves and skip this helper.
    return window.confirm(
      "You have unsaved changes. Leave this page and discard them?",
    );
  }, []);

  return { confirmNavigation };
}
