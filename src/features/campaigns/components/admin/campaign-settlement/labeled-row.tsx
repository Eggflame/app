import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function LabeledRow({
  label,
  end,
  className,
  children,
  ...rest
}: ComponentProps<"div"> & { label: string; end?: ReactNode }) {
  return (
    <div
      className={cn(
        "grid items-start gap-2 border-t py-3.5 first:border-t-0 first:pt-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4",
        className,
      )}
      {...rest}
    >
      <p className="pt-0.5 text-[13px] text-muted-foreground">{label}</p>
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        {end && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {end}
          </div>
        )}
      </div>
    </div>
  );
}
