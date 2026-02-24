import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusColors: Record<string, string> = {
  // Campaign statuses
  draft: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  completed: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  paused: "border-slate-500/30 bg-slate-500/10 text-slate-400",
  // Deliverable statuses
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  submitted: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  paid: "border-violet-500/30 bg-violet-500/10 text-violet-400",
  // Member roles
  owner: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  admin: "border-violet-500/30 bg-violet-500/10 text-violet-400",
  member: "border-slate-500/30 bg-slate-500/10 text-slate-400",
  // Organization types
  brand: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  creator: "border-violet-500/30 bg-violet-500/10 text-violet-400",
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "capitalize",
        statusColors[status.toLowerCase()] || "",
        className,
      )}
    >
      {status}
    </Badge>
  );
}
