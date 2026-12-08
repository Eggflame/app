"use client";

import {
  type Icon as IconType,
  NextIcon,
  PendingIcon,
  WarningIcon,
} from "@/components/icons";
import { Placeholder } from "@/components/shared/placeholder";
import type { WaitingOn } from "@/features/campaigns/waiting-on";
import { cn } from "@/lib/utils";

export const WAITING_ON_PRIORITY: Record<
  NonNullable<WaitingOn>["kind"],
  number
> = {
  "fix-invoice": 0,
  "fix-self-billing": 1,
  blocked: 2,
  release: 3,
  review: 4,
  invoice: 5,
};

export const WAITING_ON_OPTIONS = [
  { label: "Fix invoice", value: "fix-invoice" },
  { label: "Fix self-billing", value: "fix-self-billing" },
  { label: "Blocked payout", value: "blocked" },
  { label: "Release payouts", value: "release" },
  { label: "Approve deliverables", value: "review" },
  { label: "Brand payment", value: "invoice" },
];

type WaitingOnTone = "destructive" | "primary" | "muted";

const WAITING_ON_TONE: Record<NonNullable<WaitingOn>["kind"], WaitingOnTone> = {
  "fix-invoice": "destructive",
  "fix-self-billing": "destructive",
  blocked: "destructive",
  release: "primary",
  review: "primary",
  invoice: "muted",
};

const TONE_VISUALS: Record<
  WaitingOnTone,
  { icon: IconType; tileClass: string; textClass: string }
> = {
  destructive: {
    icon: WarningIcon,
    tileClass: "bg-destructive text-destructive-foreground",
    textClass: "font-medium text-foreground",
  },
  primary: {
    icon: NextIcon,
    tileClass: "bg-foreground text-background",
    textClass: "font-medium text-foreground",
  },
  muted: {
    icon: PendingIcon,
    tileClass:
      "bg-secondary text-muted-foreground ring-1 ring-inset ring-input",
    textClass: "text-muted-foreground",
  },
};

function WaitingOnText({ value }: { value: NonNullable<WaitingOn> }) {
  switch (value.kind) {
    case "release":
      return (
        <>
          Release {value.count} payout{value.count !== 1 ? "s" : ""}
        </>
      );
    case "blocked":
      return value.count === 1 ? (
        <>Payout blocked</>
      ) : (
        <>{value.count} payouts blocked</>
      );
    case "review":
      return (
        <>
          Approve {value.count} deliverable{value.count !== 1 ? "s" : ""}
        </>
      );
    case "invoice":
      return <>Brand payment</>;
    case "fix-invoice":
      return <>Fix invoice</>;
    case "fix-self-billing":
      return <>Fix self-billing</>;
  }
}

export function WaitingOnCell({ value }: { value: WaitingOn }) {
  if (!value) return <Placeholder tone="muted" />;
  const tone = WAITING_ON_TONE[value.kind];
  const { icon: Icon, tileClass, textClass } = TONE_VISUALS[tone];
  return (
    <div className="flex min-w-0 items-center gap-2" data-tone={tone}>
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-sm",
          tileClass,
        )}
      >
        <Icon aria-hidden className="size-3" weight="bold" />
      </span>
      <span className={cn("truncate", textClass)}>
        <WaitingOnText value={value} />
      </span>
    </div>
  );
}
