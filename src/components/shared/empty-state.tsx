import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  message: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  message,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div className="bg-muted/50 flex h-12 w-12 items-center justify-center rounded-full border border-border/50">
        <Icon className="text-muted-foreground h-5 w-5" />
      </div>
      <div className="text-center space-y-1">
        <p className="text-muted-foreground text-sm font-medium">{message}</p>
        {description && (
          <p className="text-muted-foreground/70 text-xs max-w-xs">
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
