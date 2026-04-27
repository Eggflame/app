import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type BadgeVariant = ComponentProps<typeof Badge>["variant"];

const STATUS_CONFIG: Record<string, { variant: BadgeVariant; dot: string }> = {
  // Campaign statuses
  draft: { variant: "secondary", dot: "bg-muted-foreground" },
  active: { variant: "success", dot: "bg-success" },
  completed: { variant: "secondary", dot: "bg-foreground" },
  paused: { variant: "warning", dot: "bg-warning" },

  // Invoice / payout statuses
  pending: { variant: "warning", dot: "bg-warning" },
  paid: { variant: "success", dot: "bg-success" },
  open: { variant: "warning", dot: "bg-warning" },
  overdue: { variant: "destructive", dot: "bg-destructive" },
  cancelled: { variant: "destructive", dot: "bg-destructive" },
  void: { variant: "secondary", dot: "bg-muted-foreground" },
  released: { variant: "success", dot: "bg-success" },
  awaiting_payment: { variant: "secondary", dot: "bg-muted-foreground" },

  // Deliverable statuses
  submitted: { variant: "info", dot: "bg-info" },
  approved: { variant: "success", dot: "bg-success" },
  published: { variant: "success", dot: "bg-success" },
  revision: { variant: "warning", dot: "bg-warning" },
  rejected: { variant: "destructive", dot: "bg-destructive" },

  // Invitation statuses
  accepted: { variant: "success", dot: "bg-success" },
  expired: { variant: "secondary", dot: "bg-muted-foreground" },
  invited: { variant: "info", dot: "bg-info" },
  canceled: { variant: "secondary", dot: "bg-muted-foreground" },

  // User / connect statuses
  verified: { variant: "success", dot: "bg-success" },
  unverified: { variant: "secondary", dot: "bg-muted-foreground" },
  incomplete: { variant: "warning", dot: "bg-warning" },
};

const DEFAULT_CONFIG: { variant: BadgeVariant; dot: string } = {
  variant: "outline",
  dot: "bg-muted-foreground",
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status.toLowerCase()] ?? DEFAULT_CONFIG;

  return (
    <Badge
      variant={config.variant}
      className={cn("capitalize gap-1.5", className)}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", config.dot)} />
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

export function getStatusVariant(status: string): BadgeVariant {
  return STATUS_CONFIG[status.toLowerCase()]?.variant ?? "outline";
}
