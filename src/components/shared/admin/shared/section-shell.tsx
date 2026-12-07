export function SectionShell({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 @2xl:grid-cols-[260px_minmax(0,1fr)]">
        <header className="space-y-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </header>
        <div className="min-w-0 max-w-4xl space-y-4">
          {children}
          {action && <div className="flex justify-end">{action}</div>}
        </div>
      </div>
    </section>
  );
}
