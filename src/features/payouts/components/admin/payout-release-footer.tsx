import { Button } from "@/components/ui/button";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import type { releasablePayoutGate } from "@/features/payouts/eligibility";

type Gate = ReturnType<typeof releasablePayoutGate>;

export function PayoutReleaseFooter({
  gate,
  payoutId,
  creatorName,
  amountFormatted,
  invoicePaid,
}: {
  gate: Gate;
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
  invoicePaid: boolean;
}) {
  return (
    <StickyFooter variant="actions">
      <StickyFooterStatus
        message={
          gate.eligible
            ? "Ready to release."
            : invoicePaid
              ? gate.reason
              : "Waiting on brand invoice payment."
        }
      />
      {gate.eligible ? (
        <ReleaseSinglePayoutButton
          payoutId={payoutId}
          creatorName={creatorName}
          amountFormatted={amountFormatted}
          variant="labeled"
        />
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button size="sm" disabled>
                Release {amountFormatted}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{gate.reason}</TooltipContent>
        </Tooltip>
      )}
    </StickyFooter>
  );
}
