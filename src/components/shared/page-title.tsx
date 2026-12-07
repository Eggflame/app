import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageTitle({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <h1 className={cn("page-title", className)} title={title}>
      {children}
    </h1>
  );
}
