// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { CampaignsDataTable as DataTable } from "@/features/campaigns/components/admin/data-table";
import {
  deriveCampaignLastActivity,
  getCampaignsForAdminTable,
} from "@/features/campaigns/db";
import {
  toTableCreator,
  uniqueCreators,
} from "@/features/campaigns/table-creators";
import { deriveWaitingOn } from "@/features/campaigns/waiting-on";
import { storedInvoiceAdjustments } from "@/features/payouts/eligibility";
import { storedTransferFacts } from "@/features/payouts/transfer-state";
import { requireAdmin } from "@/lib/auth-helpers";
import { asCents, sumCents } from "@/lib/money";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  await requireAdmin();

  const campaigns = await getCampaignsForAdminTable();

  const rows = campaigns.map((campaign) => {
    const storedInvoice = campaign.invoices[0];
    const invoice = storedInvoice
      ? { ...storedInvoice, ...storedInvoiceAdjustments(storedInvoice) }
      : null;
    const lineItems = campaign.lineItems.map((li) => {
      const payout =
        li.payouts.find((p) => p.stripeTransferId) ?? li.payouts[0] ?? null;
      return {
        amount: asCents(li.amount),
        deliverable: li.deliverable ? { status: li.deliverable.status } : null,
        payout: payout && { ...payout, ...storedTransferFacts(payout) },
      };
    });

    return {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      brandId: campaign.brandId,
      brandName: campaign.brand?.organization.name ?? null,
      creators: uniqueCreators(
        campaign.lineItems.map((li) => toTableCreator(li.creator)),
      ),
      waitingOn: deriveWaitingOn({
        status: campaign.status,
        archived: campaign.archivedAt != null,
        invoice,
        lineItems,
      }),
      lastActivity: deriveCampaignLastActivity(campaign),
      createdAt: campaign.createdAt,
      totalCents: sumCents(
        ...campaign.lineItems.map((li) => asCents(li.amount)),
        asCents(campaign.platformFeeAmount),
      ),
      currency: campaign.currency,
      archived: campaign.archivedAt != null,
    };
  });

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across creators and brands."
      />

      <DataTable data={rows} />
    </div>
  );
}
