import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StickyFooter } from "@/components/ui/sticky-footer";
import { ReleaseAnywayButton } from "@/features/payouts/components/admin/release-anyway-button";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";

export function PayoutReleaseFooter({
  blockers,
  payoutId,
  creatorName,
  amountFormatted,
  releasableBeforePaid,
}: {
  blockers: string[];
  payoutId: string;
  creatorName: string;
  amountFormatted: string;
  releasableBeforePaid: boolean;
}) {
  const lines = blockers.length > 0 ? blockers : ["Ready to release."];
  return (
    <StickyFooter variant="actions" className="justify-end">
      <ul
        id="payout-release-status"
        className="space-y-0.5 text-sm text-foreground"
      >
        {lines.map((line) => (
          <li key={line} className="flex items-center justify-end gap-1.5">
            {blockers.length > 0 && (
              <TriangleAlert
                className="size-4 shrink-0 text-warning"
                aria-hidden
              />
            )}
            {line}
          </li>
        ))}
      </ul>
      {blockers.length === 0 ? (
        <ReleaseSinglePayoutButton
          payoutId={payoutId}
          creatorName={creatorName}
          amountFormatted={amountFormatted}
        />
      ) : releasableBeforePaid ? (
        <ReleaseAnywayButton
          payoutId={payoutId}
          creatorName={creatorName}
          amountFormatted={amountFormatted}
        />
      ) : (
        <Button
          size="sm"
          className="shrink-0"
          disabled
          aria-describedby="payout-release-status"
        >
          Release {amountFormatted}
        </Button>
      )}
    </StickyFooter>
  );
}
