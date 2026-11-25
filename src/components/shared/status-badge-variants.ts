import type { VariantProps } from "class-variance-authority";
import type { badgeVariants } from "@/components/ui/badge-variants";

export type StatusBadgeVariant = NonNullable<
  VariantProps<typeof badgeVariants>["variant"]
>;

export interface StatusVisual {
  variant: StatusBadgeVariant;
  dot: string;
}

// Status palette is grouped by *meaning*, not by feature module, so the
// same color carries the same signal everywhere:
//   secondary  . Pre-state, nothing to do yet
//   info       . In flight on the normal happy path
//   success    . Terminal positive
//   warning    . Needs admin attention
//   destructive. Terminal negative
//   outline    . Neutral, out of the way (archived and unmapped statuses)
const SECONDARY: StatusVisual = {
  variant: "secondary",
  dot: "bg-muted-foreground",
};
const INFO: StatusVisual = { variant: "info", dot: "bg-info" };
const SUCCESS: StatusVisual = { variant: "success", dot: "bg-success" };
const WARNING: StatusVisual = { variant: "warning", dot: "bg-warning" };
const DESTRUCTIVE: StatusVisual = {
  variant: "destructive-filled",
  dot: "bg-destructive",
};

const OUTLINE: StatusVisual = {
  variant: "outline",
  dot: "bg-muted-foreground",
};

const STATUS_VISUALS: Record<string, StatusVisual> = {
  draft: SECONDARY,
  awaiting_payment: SECONDARY,
  unverified: SECONDARY,
  void: SECONDARY,
  not_set_up: SECONDARY,

  active: INFO,
  open: INFO,
  pending: INFO,
  in_progress: INFO,
  submitted: INFO,
  invited: INFO,
  incomplete: INFO,
  onboarding: INFO,

  completed: SUCCESS,
  paid: SUCCESS,
  released: SUCCESS,
  approved: SUCCESS,
  published: SUCCESS,
  accepted: SUCCESS,
  verified: SUCCESS,
  set_up: SUCCESS,

  paused: WARNING,
  revision: WARNING,
  stripe_pending: WARNING,

  canceled: DESTRUCTIVE,
  cancelled: DESTRUCTIVE,
  rejected: DESTRUCTIVE,
  expired: DESTRUCTIVE,
  overdue: DESTRUCTIVE,
  uncollectible: DESTRUCTIVE,
  archived: OUTLINE,
};

export function resolveStatusVisual(status: string): StatusVisual {
  return STATUS_VISUALS[status.toLowerCase()] ?? OUTLINE;
}
