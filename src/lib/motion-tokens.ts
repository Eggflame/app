import type { Transition, Variants } from "motion/react";

// Mirrors --duration-* / --ease-* in src/app/globals.css. Framer's JS-driven
// animations can't read CSS custom properties directly, so these numbers are
// the canonical source for motion code; keep them in sync with globals.css.
export const MOTION_DURATION = {
  fast: 0.1,
  normal: 0.15,
  slow: 0.25,
  slower: 0.32,
} as const;

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
const EASE_SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

export const MOTION_EASE = {
  out: EASE_OUT,
  inOut: EASE_IN_OUT,
  spring: EASE_SPRING,
} as const;

export type MotionPreset =
  | "enter"
  | "exit"
  | "tabSwitch"
  | "statusFlip"
  | "saveConfirm";

export const MOTION_TRANSITIONS: Record<MotionPreset, Transition> = {
  enter: { duration: MOTION_DURATION.normal, ease: MOTION_EASE.out },
  exit: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.out },
  tabSwitch: { duration: MOTION_DURATION.slower, ease: MOTION_EASE.out },
  statusFlip: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.inOut },
  saveConfirm: { duration: MOTION_DURATION.slow, ease: MOTION_EASE.spring },
};

export const INSTANT_TRANSITION: Transition = { duration: 0 };

export const enterExitVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
};

export const statusFlipVariants: Variants = {
  initial: { opacity: 0, y: -2 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 2 },
};

export const saveConfirmVariants: Variants = {
  initial: { opacity: 0, scale: 0.92 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.92 },
};
