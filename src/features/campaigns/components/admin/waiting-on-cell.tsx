"use client";

import { Placeholder } from "@/components/shared/placeholder";
import type { WaitingOn } from "@/features/campaigns/waiting-on";
import { cn } from "@/lib/utils";

export const WAITING_ON_PRIORITY: Record<
  NonNullable<WaitingOn>["kind"],
  number
> = {
  "fix-invoice": 0,
  "fix-self-billing": 1,
  release: 2,
  review: 3,
  invoice: 4,
};

export const WAITING_ON_OPTIONS = [
  { label: "Fix invoice", value: "fix-invoice" },
  { label: "Fix self-billing", value: "fix-self-billing" },
  { label: "Release payouts", value: "release" },
  { label: "Approve deliverables", value: "review" },
  { label: "Brand payment", value: "invoice" },
];

function isOwnAction(w: NonNullable<WaitingOn>): boolean {
  return w.kind !== "invoice";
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
    case "fix-invoice":
      return <>Fix invoice</>;
    case "fix-self-billing":
      return <>Fix self-billing</>;
  }
}

export function WaitingOnCell({ value }: { value: WaitingOn }) {
  if (!value) return <Placeholder tone="muted" />;
  return (
    <div
      className={cn(
        "truncate",
        isOwnAction(value)
          ? "font-medium text-foreground"
          : "text-muted-foreground",
      )}
    >
      <WaitingOnText value={value} />
    </div>
  );
}
