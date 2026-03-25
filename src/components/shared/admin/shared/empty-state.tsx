import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  message: string;
}

export function EmptyState({ icon: Icon, message }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10">
      <div className="bg-muted flex h-12 w-12 items-center justify-center rounded-lg">
        <Icon className="text-muted-foreground h-6 w-6" />
      </div>
      <p className="text-muted-foreground text-sm">{message}</p>
    </div>
  );
}
