import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function MediaRow({
  icon,
  end,
  className,
  children,
  ...rest
}: {
  icon: ReactNode;
  end?: ReactNode;
  children: ReactNode;
} & ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 border-t py-3 first:border-t-0 first:pt-0",
        className,
      )}
      {...rest}
    >
      <span className="flex size-[34px] shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {end && (
        <div className="ml-auto flex shrink-0 items-center gap-1.5">{end}</div>
      )}
    </div>
  );
}
