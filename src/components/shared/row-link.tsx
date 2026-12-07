import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function RowLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "-my-2 inline-flex min-h-9 items-center gap-1 whitespace-nowrap py-2 text-small font-medium text-muted-foreground transition-colors hover:text-foreground md:my-0 md:min-h-0 md:py-0",
        className,
      )}
      {...props}
    />
  );
}
