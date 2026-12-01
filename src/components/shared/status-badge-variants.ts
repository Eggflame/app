import type { VariantProps } from "class-variance-authority";
import type {
  StatusIcon,
  StatusTone,
} from "@/components/shared/status-registry";
import type { badgeVariants } from "@/components/ui/badge-variants";

export type StatusBadgeVariant = NonNullable<
  VariantProps<typeof badgeVariants>["variant"]
>;

export type { StatusTone } from "@/components/shared/status-registry";

export interface StatusVisual {
  tone: StatusTone;
  variant: StatusBadgeVariant;
  icon: StatusIcon;
  iconClass: string;
}

const TONE_VISUALS: Record<StatusTone, StatusVisual> = {
  "not-started": {
    tone: "not-started",
    variant: "not-started",
    icon: "dashed",
    iconClass: "",
  },
  running: {
    tone: "running",
    variant: "running",
    icon: "half",
    iconClass: "text-info",
  },
  done: {
    tone: "done",
    variant: "done",
    icon: "check",
    iconClass: "text-success",
  },
  stopped: {
    tone: "stopped",
    variant: "stopped",
    icon: "slash",
    iconClass: "",
  },
  late: { tone: "late", variant: "late", icon: "clock", iconClass: "" },
  failed: { tone: "failed", variant: "failed", icon: "alert", iconClass: "" },
  yours: { tone: "yours", variant: "yours", icon: "arrow", iconClass: "" },
  "yours-late": {
    tone: "yours-late",
    variant: "yours-late",
    icon: "clock",
    iconClass: "",
  },
};

/** For a status shown without a kind, such as the "Overdue" flag beside a date. */
const GENERIC_TONES: Record<string, StatusTone> = {
  draft: "not-started",
  invited: "not-started",
  not_set_up: "not-started",

  completed: "done",
  paid: "done",
  released: "done",
  approved: "done",
  published: "done",
  accepted: "done",
  verified: "done",
  set_up: "done",

  canceled: "stopped",
  cancelled: "stopped",
  archived: "stopped",
  void: "stopped",

  overdue: "late",
  expired: "late",

  rejected: "failed",
  failed: "failed",
  uncollectible: "failed",
};

export function resolveStatusTone(status: string): StatusTone {
  return GENERIC_TONES[status.toLowerCase()] ?? "running";
}

export function resolveStatusVisual(status: string): StatusVisual {
  return TONE_VISUALS[resolveStatusTone(status)];
}

export function toneVisual(tone: StatusTone): StatusVisual {
  return TONE_VISUALS[tone];
}
