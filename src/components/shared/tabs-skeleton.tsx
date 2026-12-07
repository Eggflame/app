"use client";

import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export function TabsSkeleton({
  tabs,
}: {
  tabs: Record<string, { label: React.ReactNode; panel: React.ReactNode }>;
}) {
  const requested = useSearchParams()?.get("tab") ?? "";
  const names = Object.keys(tabs);
  const active = Object.hasOwn(tabs, requested) ? requested : names[0];

  return (
    <div className="flex flex-col gap-2">
      <div className="mb-6 border-b border-border">
        <div className="-mb-px inline-flex h-9 w-fit items-center gap-1 p-[3px]">
          {Object.entries(tabs).map(([name, tab]) => (
            <span
              key={name}
              className={cn(
                "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-1 text-sm font-medium",
                name === active
                  ? "text-foreground after:absolute after:inset-x-0 after:bottom-[-5px] after:h-0.5 after:bg-foreground"
                  : "text-foreground/60 dark:text-muted-foreground",
              )}
            >
              {tab.label}
            </span>
          ))}
        </div>
      </div>
      <div className={cn(active !== names.at(-1) && "mb-6")}>
        {tabs[active].panel}
      </div>
    </div>
  );
}
