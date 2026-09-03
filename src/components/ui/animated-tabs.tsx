"use client";

import { motion } from "motion/react";
import type * as React from "react";
import { createContext, use, useState } from "react";
import { useMotionTransition } from "@/components/shared/motion";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useTabsUrlState } from "@/hooks/use-tabs-url-state";
import { enterExitVariants } from "@/lib/motion-tokens";
import { cn } from "@/lib/utils";

const ActiveTabContext = createContext("");
const TabPanelActiveContext = createContext(true);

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

  return (
    <ActiveTabContext value={value}>
      <Tabs
        value={value}
        onValueChange={onValueChange}
        className={className}
        {...props}
      >
        {children}
      </Tabs>
    </ActiveTabContext>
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
  const isActive = use(ActiveTabContext) === value;
  const transition = useMotionTransition("tabSwitch");

  return (
    // forceMount keeps inactive panels mounted so form state survives tab
    // switches; Radix skips its own `hidden` handling then, so hide via state.
    <TabsContent
      forceMount
      value={value}
      className={cn(
        "text-sm flex-1 outline-none data-[state=inactive]:hidden",
        className,
      )}
    >
      <motion.div
        variants={enterExitVariants}
        initial={false}
        animate={isActive ? "animate" : "initial"}
        transition={transition}
      >
        <TabPanelActiveContext value={isActive}>
          {children}
        </TabPanelActiveContext>
      </motion.div>
    </TabsContent>
  );
}

/** True outside any tab panel; inside one, whether that panel is the active tab. */
function useTabPanelActive() {
  return use(TabPanelActiveContext);
}

export { AnimatedTabs, AnimatedTabsContent, useTabPanelActive };
