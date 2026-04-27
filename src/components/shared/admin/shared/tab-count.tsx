export function TabCount({ children }: { children: number }) {
  if (!children) return null;
  return (
    <span className="ml-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums transition-colors [[data-state=active]_&]:bg-foreground/10 [[data-state=active]_&]:text-foreground/80">
      {children}
    </span>
  );
}
