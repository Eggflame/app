import type { InvoiceSummary } from "@/features/campaigns/components/admin/campaign-lifecycle/types";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import { DeliverablesSection } from "@/features/campaigns/components/admin/campaign-settlement/deliverables-section";
import { InvoiceCard } from "@/features/campaigns/components/admin/campaign-settlement/invoice-card";
import { PayoutsSection } from "@/features/campaigns/components/admin/campaign-settlement/payouts-section";
import { SectionLabel } from "@/features/campaigns/components/admin/campaign-settlement/section-label";
import type { EnrichedPayout } from "@/features/payouts/db";
import type { Campaign } from "@/generated/prisma/client";

interface Props {
  campaign: Campaign & { brand: { organization: { name: string } } | null };
  previewRows: LineItemPreviewRow[];
  payouts: EnrichedPayout[];
  invoice: InvoiceSummary;
  invoicePaid: boolean;
}

export function CampaignReadOnlyDetails({
  campaign,
  previewRows,
  payouts,
  invoice,
  invoicePaid,
}: Props) {
  const subtotalCents = previewRows.reduce((sum, r) => sum + r.amountCents, 0);
  const campaignActive = campaign.status === "active";

  return (
    <div className="space-y-8">
      {campaign.brief && (
        <section>
          <SectionLabel>Brief</SectionLabel>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
            {campaign.brief}
          </p>
        </section>
      )}

      <InvoiceCard
        invoice={invoice}
        campaignCurrency={campaign.currency}
        subtotalCents={subtotalCents}
        platformFeeCents={campaign.platformFeeAmount}
        brandName={campaign.brand?.organization.name ?? "—"}
        referenceId={campaign.referenceId}
      />

      <DeliverablesSection
        rows={previewRows}
        campaignCurrency={campaign.currency}
        invoicePaid={invoicePaid}
        campaignActive={campaignActive}
      />

      <PayoutsSection
        rows={previewRows}
        payouts={payouts}
        campaignCurrency={campaign.currency}
        invoiceStatus={invoice?.stripeInvoiceStatus ?? null}
      />
    </div>
  );
}
