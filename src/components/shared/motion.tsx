"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import {
  INSTANT_TRANSITION,
  MOTION_TRANSITIONS,
  type MotionPreset,
  saveConfirmVariants,
  statusFlipVariants,
} from "@/lib/motion-tokens";

export function useMotionTransition(preset: MotionPreset) {
  const prefersReducedMotion = useReducedMotion();
  return prefersReducedMotion ? INSTANT_TRANSITION : MOTION_TRANSITIONS[preset];
}

export function StatusFlip({
  flipKey,
  children,
  className,
}: {
  flipKey: string;
  children: ReactNode;
  className?: string;
}) {
  const transition = useMotionTransition("statusFlip");

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={flipKey}
        variants={statusFlipVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={transition}
        className={className}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

export function SaveConfirm({
  confirmKey,
  children,
  className,
}: {
  confirmKey: string | number;
  children: ReactNode;
  className?: string;
}) {
  const transition = useMotionTransition("saveConfirm");

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={confirmKey}
        variants={saveConfirmVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={transition}
        className={className}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}
