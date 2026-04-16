"use client";

import { motion } from "motion/react";
import type * as React from "react";
import { createContext, use, useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const HasInteractedContext = createContext(false);

function AnimatedTabs({
  defaultValue,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Tabs> & { defaultValue: string }) {
  const [activeTab, setActiveTab] = useState(defaultValue);
  const [hasInteracted, setHasInteracted] = useState(false);

  const handleChange = (value: string) => {
    setHasInteracted(true);
    setActiveTab(value);
  };

  return (
    <HasInteractedContext value={hasInteracted}>
      <Tabs
        value={activeTab}
        onValueChange={handleChange}
        className={className}
        {...props}
      >
        {children}
      </Tabs>
    </HasInteractedContext>
  );
}

function AnimatedTabsContent({
  value,
  children,
  className,
}: {
  value: string;
  children: React.ReactNode;
  className?: string;
}) {
  const hasInteracted = use(HasInteractedContext);

  return (
    <TabsContent
      value={value}
      className={cn("text-sm flex-1 outline-none", className)}
    >
      <motion.div
        initial={hasInteracted ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        {children}
      </motion.div>
    </TabsContent>
  );
}

export { AnimatedTabs, AnimatedTabsContent };
