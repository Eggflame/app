import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  message: string;
}

export function EmptyState({ icon: Icon, message }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div className="bg-muted/60 flex h-14 w-14 items-center justify-center rounded-xl border border-border/50">
        <Icon className="text-muted-foreground h-6 w-6" />
      </div>
      <p className="text-muted-foreground text-sm">{message}</p>
    </div>
  );
}
