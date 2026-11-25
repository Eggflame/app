import { cn } from "@/lib/utils";

export function SectionShell({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 md:grid-cols-[260px_minmax(0,1fr)]",
        className,
      )}
    >
      <header className="space-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </header>
      <div className="min-w-0 space-y-4">
        {children}
        {action && <div className="flex justify-end">{action}</div>}
      </div>
    </section>
  );
}
