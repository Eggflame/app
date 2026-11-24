import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function BrandPageTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h1
      className={cn(
        "text-[26px]/8 font-bold tracking-[-0.025em] md:text-[30px]/9",
        className,
      )}
    >
      {children}
    </h1>
  );
}

export function BrandSectionHeading({
  children,
  count,
}: {
  children: ReactNode;
  count?: number;
}) {
  return (
    <h2 className="flex items-baseline gap-2 text-lg/6 font-bold tracking-[-0.015em]">
      <span>{children}</span>
      {count !== undefined && (
        <span className="font-sans text-sm font-medium tracking-normal text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </h2>
  );
}
