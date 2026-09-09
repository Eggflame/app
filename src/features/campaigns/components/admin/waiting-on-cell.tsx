"use client";

import {
  Banknote,
  ClipboardCheck,
  Hourglass,
  type LucideIcon,
  Receipt,
} from "lucide-react";
import { DateCell } from "@/components/shared/date-cell";
import { Placeholder } from "@/components/shared/placeholder";
import type { WaitingOn } from "@/features/campaigns/waiting-on";
import { cn } from "@/lib/utils";

export const WAITING_ON_PRIORITY: Record<
  NonNullable<WaitingOn>["kind"],
  number
> = {
  release: 0,
  review: 1,
  funds: 2,
  invoice: 3,
};

export const WAITING_ON_OPTIONS = [
  { label: "To release", value: "release" },
  { label: "To review", value: "review" },
  { label: "Funds", value: "funds" },
  { label: "Invoice", value: "invoice" },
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
    case "funds":
      return { icon: Hourglass, own: false };
    case "invoice":
      return { icon: Receipt, own: false };
  }
}

function WaitingOnText({ value }: { value: NonNullable<WaitingOn> }) {
  switch (value.kind) {
    case "release":
      return <>{value.count} to release</>;
    case "review":
      return <>{value.count} to review</>;
    case "invoice":
      return <>Invoice</>;
    case "funds":
      return (
        <>
          Funds on{" "}
          <DateCell
            date={value.availableAt}
            options={{ month: "short", day: "numeric" }}
          />
        </>
      );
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
        className={cn("size-3.5", own ? "text-primary" : "opacity-70")}
      />
      <WaitingOnText value={value} />
    </span>
  );
}
