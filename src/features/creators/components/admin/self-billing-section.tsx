import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/format";

export function SelfBillingSection({ agreedAt }: { agreedAt: Date | null }) {
  return (
    <SectionShell
      title="Self-billing"
      description="The creator's agreement that Eggflame issues invoices on their behalf."
    >
      <div className="flex items-center gap-3">
        <StatusBadge
          kind="selfBilling"
          status={agreedAt ? "agreed" : "not_agreed"}
        />
        <span className="text-sm text-muted-foreground">
          {agreedAt
            ? `Self-billing agreed ${formatDate(agreedAt)}`
            : "Self-billing not agreed"}
        </span>
      </div>
    </SectionShell>
  );
}
