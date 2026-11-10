import type { ComponentProps, ReactNode } from "react";

export function LabeledRow({
  label,
  end,
  className,
  children,
  ...rest
}: ComponentProps<"div"> & { label: string; end?: ReactNode }) {
  return (
    <div className={className} {...rest}>
      <p className="mb-2 text-[13px] text-muted-foreground">{label}</p>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        {end && (
          <div className="flex h-5 w-19 shrink-0 items-center gap-1">{end}</div>
        )}
      </div>
    </div>
  );
}
