"use client";

import {
  Banknote,
  ClipboardCheck,
  type LucideIcon,
  Receipt,
} from "lucide-react";
import { Placeholder } from "@/components/shared/placeholder";
import type { WaitingOn } from "@/features/campaigns/waiting-on";
import { cn } from "@/lib/utils";

export const WAITING_ON_PRIORITY: Record<
  NonNullable<WaitingOn>["kind"],
  number
> = {
  release: 0,
  review: 1,
  invoice: 2,
};

export const WAITING_ON_OPTIONS = [
  { label: "Release payouts", value: "release" },
  { label: "Approve deliverables", value: "review" },
  { label: "Brand payment", value: "invoice" },
];

function waitingOnMeta(w: NonNullable<WaitingOn>): {
  icon: LucideIcon;
  own: boolean;
} {
  switch (w.kind) {
    case "release":
      return { icon: Banknote, own: true };
    case "review":
      return { icon: ClipboardCheck, own: true };
    case "invoice":
      return { icon: Receipt, own: false };
  }
}

function WaitingOnText({ value }: { value: NonNullable<WaitingOn> }) {
  switch (value.kind) {
    case "release":
      return (
        <>
          Release {value.count} payout{value.count !== 1 ? "s" : ""}
        </>
      );
    case "review":
      return (
        <>
          Approve {value.count} deliverable{value.count !== 1 ? "s" : ""}
        </>
      );
    case "invoice":
      return <>Brand payment</>;
  }
}

export function WaitingOnCell({ value }: { value: WaitingOn }) {
  if (!value) return <Placeholder tone="faint" />;
  const { icon: Icon, own } = waitingOnMeta(value);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm",
        own ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      <Icon
        aria-hidden
        className={cn("size-3.5", own ? "text-primary-text" : "opacity-70")}
      />
      <WaitingOnText value={value} />
    </span>
  );
}
