import type { VariantProps } from "class-variance-authority";
import type { badgeVariants } from "@/components/ui/badge-variants";

export type StatusBadgeVariant = NonNullable<
  VariantProps<typeof badgeVariants>["variant"]
>;

export type StatusTone = "danger" | "warning" | "ok" | "neutral";

export interface StatusVisual {
  tone: StatusTone;
  variant: StatusBadgeVariant;
  dot: string;
}

const TONE_VISUALS: Record<StatusTone, StatusVisual> = {
  danger: { tone: "danger", variant: "danger", dot: "bg-destructive" },
  warning: { tone: "warning", variant: "warning", dot: "bg-warning" },
  ok: { tone: "ok", variant: "success", dot: "bg-success" },
  neutral: { tone: "neutral", variant: "neutral", dot: "bg-foreground" },
};

const STATUS_TONES: Record<string, StatusTone> = {
  completed: "ok",
  paid: "ok",
  released: "ok",
  approved: "ok",
  published: "ok",
  accepted: "ok",
  verified: "ok",
  set_up: "ok",

  paused: "warning",
  revision: "warning",
  overdue: "warning",
  stripe_pending: "warning",

  canceled: "danger",
  cancelled: "danger",
  rejected: "danger",
  expired: "danger",
  failed: "danger",
};

export function resolveStatusTone(status: string): StatusTone {
  return STATUS_TONES[status.toLowerCase()] ?? "neutral";
}

export function resolveStatusVisual(status: string): StatusVisual {
  return TONE_VISUALS[resolveStatusTone(status)];
}
