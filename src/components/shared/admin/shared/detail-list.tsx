import { cn } from "@/lib/utils";

export function DetailList({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <dl
      className={cn(
        "divide-y divide-border/60 rounded-lg border bg-card/50 text-sm",
        className,
      )}
    >
      {children}
    </dl>
  );
}

export function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(140px,_1fr)_2fr] items-center gap-4 px-4 py-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex justify-end text-right">{children}</dd>
    </div>
  );
}
