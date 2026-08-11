"use client";

import { flushSync } from "react-dom";

/** Runs a state update inside a view transition so rows morph to their new spot. */
export function withViewTransition(update: () => void) {
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => {
      ready: Promise<void>;
      finished: Promise<void>;
    };
  };
  if (doc.startViewTransition) {
    // A transition started while another runs aborts the first; swallow the
    // rejections so they don't surface as unhandled runtime errors.
    const transition = doc.startViewTransition(() => flushSync(update));
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
  } else {
    update();
  }
}
