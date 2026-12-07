import { cn } from "@/lib/utils";

export function SectionShell({
  title,
  description,
  action,
  wide,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="@container">
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4",
          !wide && "@2xl:grid-cols-[260px_minmax(0,1fr)]",
        )}
      >
        <header className="space-y-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </header>
        <div
          className={cn("min-w-0 space-y-4", wide ? "max-w-221" : "max-w-xl")}
        >
          {children}
          {action && <div className="flex justify-end">{action}</div>}
        </div>
      </div>
    </section>
  );
}
