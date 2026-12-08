import { ExternalLinkIcon } from "@/components/icons";
import { BalanceChart } from "@/components/shared/admin/dashboard/balance-chart";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { stripeDashboardUrl } from "@/config/stripe";
import type { BalanceRow } from "@/features/payouts/balance-segments";

export function BalanceSection({
  rows,
  unavailable,
}: {
  rows: BalanceRow[];
  unavailable: boolean;
}) {
  if (!unavailable && rows.length === 0) return null;

  const action = (
    <a
      href={stripeDashboardUrl("/balance/overview")}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-small text-muted-foreground transition-colors hover:text-foreground"
    >
      View in Stripe
      <ExternalLinkIcon className="size-3.5" />
    </a>
  );

  return (
    <DashboardSection
      title="Balance"
      action={action}
      className="flex flex-1 flex-col"
    >
      {unavailable ? (
        <p className="flex-1 rounded-lg border px-4 py-3 text-sm text-muted-foreground">
          Stripe balance unavailable
        </p>
      ) : (
        <div className="flex flex-1 flex-col rounded-lg border p-4">
          <BalanceChart rows={rows} />
        </div>
      )}
    </DashboardSection>
  );
}
