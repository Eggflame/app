import type { PayoutSetupState } from "@/features/creator-app/payout-setup";
import { cn } from "@/lib/utils";

const STATUS: Record<
  PayoutSetupState,
  { label: string; hint: string; dot: string }
> = {
  verified: {
    label: "Verified",
    hint: "Payouts go to the bank account on your Stripe account.",
    dot: "bg-success",
  },
  pending: {
    label: "In review",
    hint: "Stripe is verifying your details.",
    dot: "bg-foreground",
  },
  "action-needed": {
    label: "Action needed",
    hint: "Stripe needs more details before it can pay you.",
    dot: "bg-warning",
  },
  "not-connected": {
    label: "Not connected",
    hint: "Connect a Stripe account to get paid.",
    dot: "bg-muted-foreground/50",
  },
};

export function PayoutStatus({ state }: { state: PayoutSetupState }) {
  const status = STATUS[state];
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="inline-flex items-center gap-1.5 text-[13px] font-medium">
        <span className={cn("size-1.5 rounded-full", status.dot)} />
        {status.label}
      </p>
      <p className="text-xs text-muted-foreground">{status.hint}</p>
    </div>
  );
}
