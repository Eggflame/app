"use client";

import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";
import { createContext, use, useState } from "react";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const ActiveTabContext = createContext<string>("");

function AnimatedTabs({
  defaultValue,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Tabs> & { defaultValue: string }) {
  const [activeTab, setActiveTab] = useState(defaultValue);

  return (
    <ActiveTabContext value={activeTab}>
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className={className}
        {...props}
      >
        {children}
      </Tabs>
    </ActiveTabContext>
  );
}

function AnimatedTabsPanels({ children }: { children: React.ReactNode }) {
  const activeTab = use(ActiveTabContext);
  const panels = Array.isArray(children) ? children : [children];
  const activePanel = panels.find(
    (child) =>
      child != null &&
      typeof child === "object" &&
      "props" in child &&
      child.props.value === activeTab,
  );

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        {activePanel}
      </motion.div>
    </AnimatePresence>
  );
}

function AnimatedTabsPanel({
  children,
  className,
}: {
  children: React.ReactNode;
  value: string;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      className={cn("text-sm flex-1 outline-none", className)}
    >
      {children}
    </div>
  );
}

export { AnimatedTabs, AnimatedTabsPanel, AnimatedTabsPanels };
