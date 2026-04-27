import { FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Campaign } from "@/generated/prisma/client";
import { formatCurrency } from "@/lib/format";

interface CampaignOverviewProps {
  campaign: Campaign & {
    brand: { organization: { name: string } } | null;
  };
  lineItems?: Array<{
    id: string;
    amount: number;
    creatorId: string | null;
  }>;
}

export function CampaignOverview({
  campaign,
  lineItems,
}: CampaignOverviewProps) {
  const totalAmount =
    lineItems?.reduce((sum, item) => sum + item.amount, 0) ?? 0;
  const implicitFee =
    lineItems
      ?.filter((item) => !item.creatorId)
      .reduce((sum, item) => sum + item.amount, 0) ?? 0;

  return (
    <div className="space-y-8">
      <SectionShell
        title="Details"
        description="Core information about this campaign."
      >
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
          <Stat label="Brand">{campaign.brand?.organization.name || "—"}</Stat>
          <Stat label="Status">
            <StatusBadge status={campaign.status} />
          </Stat>
          {campaign.referenceId && (
            <Stat label="Reference ID" mono>
              {campaign.referenceId}
            </Stat>
          )}
          <Stat label="Quote total" mono>
            {totalAmount > 0 ? formatCurrency(totalAmount) : "—"}
          </Stat>
          {implicitFee > 0 && (
            <Stat label="Platform fee" mono muted>
              {formatCurrency(implicitFee)}
            </Stat>
          )}
        </dl>
      </SectionShell>

      <SectionShell
        title="Brief"
        description="Goals, deliverables, and notes for the creator."
      >
        {campaign.brief ? (
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {campaign.brief}
          </p>
        ) : (
          <EmptyState
            icon={FileText}
            message="No brief added yet"
            description="Add a brief in the Edit tab to describe this campaign."
          />
        )}
      </SectionShell>
    </div>
  );
}

function Stat({
  label,
  children,
  mono,
  muted,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
  muted?: boolean;
}) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.08em] font-medium text-muted-foreground">
        {label}
      </dt>
      <dd
        className={`mt-1 text-sm ${mono ? "font-mono tabular-nums" : "font-medium"} ${
          muted ? "text-muted-foreground" : ""
        }`}
      >
        {children}
      </dd>
    </div>
  );
}
