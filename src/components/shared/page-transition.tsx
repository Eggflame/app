"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useMotionTransition } from "@/components/shared/motion";
import { enterExitVariants } from "@/lib/motion-tokens";

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const transition = useMotionTransition("enter");

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={pathname}
        variants={enterExitVariants}
        initial="initial"
        animate="animate"
        transition={transition}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
