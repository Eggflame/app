"use client";

import { motion } from "motion/react";
import type * as React from "react";
import { createContext, use, useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useTabsUrlState } from "@/hooks/use-tabs-url-state";
import { cn } from "@/lib/utils";

const HasInteractedContext = createContext(false);

type AnimatedTabsProps = React.ComponentProps<typeof Tabs> & {
  defaultValue: string;
  /**
   * When set, the active tab is mirrored to `?{urlParam}=…` via the router.
   * Requires `tabs` to list every valid value so the hook can ignore garbage
   * query params.
   */
  urlParam?: string;
  tabs?: string[];
};

function AnimatedTabs({
  defaultValue,
  urlParam,
  tabs,
  className,
  children,
  ...props
}: AnimatedTabsProps) {
  return urlParam && tabs ? (
    <UrlAnimatedTabs
      defaultValue={defaultValue}
      tabs={tabs}
      className={className}
      {...props}
    >
      {children}
    </UrlAnimatedTabs>
  ) : (
    <LocalAnimatedTabs
      defaultValue={defaultValue}
      className={className}
      {...props}
    >
      {children}
    </LocalAnimatedTabs>
  );
}

function LocalAnimatedTabs({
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

function UrlAnimatedTabs({
  defaultValue,
  tabs,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Tabs> & {
  defaultValue: string;
  tabs: string[];
}) {
  const { value, onValueChange } = useTabsUrlState(defaultValue, tabs);
  const [hasInteracted, setHasInteracted] = useState(false);

  const handleChange = (next: string) => {
    setHasInteracted(true);
    onValueChange(next);
  };

  return (
    <HasInteractedContext value={hasInteracted}>
      <Tabs
        value={value}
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
