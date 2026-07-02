import type { LucideIcon } from "lucide-react";

export function EmptyCard({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
}) {
  return (
    <div className="mt-3 flex flex-col items-center gap-2 rounded-xl border border-dashed py-8 text-center">
      <Icon className="size-5 text-muted-foreground/60" />
      <div>
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground/80">{hint}</p>
      </div>
    </div>
  );
}
