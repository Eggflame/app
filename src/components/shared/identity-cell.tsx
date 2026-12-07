import type * as React from "react";
import { cn } from "@/lib/utils";

interface IdentityCellProps {
  primary: string;
  secondary?: React.ReactNode;
  adornment?: React.ReactNode;
  overflow?: "truncate" | "wrap";
  secondaryClassName?: string;
  className?: string;
}

export function IdentityCell({
  primary,
  secondary,
  adornment,
  overflow = "truncate",
  secondaryClassName,
  className,
}: IdentityCellProps) {
  const truncates = overflow === "truncate";
  const overflowClass = truncates ? "truncate" : "wrap-anywhere";
  return (
    <div
      className={cn("min-w-0", !truncates && "whitespace-normal", className)}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={cn("min-w-0 font-medium text-foreground", overflowClass)}
          title={truncates ? primary : undefined}
        >
          {primary}
        </span>
        {adornment}
      </div>
      {secondary ? (
        <div
          className={cn(
            "mt-0.5 text-xs text-muted-foreground",
            overflowClass,
            secondaryClassName,
          )}
          title={
            truncates && typeof secondary === "string" ? secondary : undefined
          }
        >
          {secondary}
        </div>
      ) : null}
    </div>
  );
}
