import type { ReactNode } from "react";

export function BrandSectionHeading({
  children,
  count,
}: {
  children: ReactNode;
  count?: number;
}) {
  return (
    <h2 className="heading flex items-baseline gap-2">
      <span>{children}</span>
      {count !== undefined && (
        <span className="font-sans text-sm font-medium text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </h2>
  );
}
