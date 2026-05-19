import { notFound } from "next/navigation";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAllBrands } from "@/features/brands/db";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { LineItemsCard } from "@/features/campaigns/components/admin/line-items-card";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import { getCreatorsWithStripeAccounts } from "@/features/creators/db";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { deriveStripeVerified } from "@/features/creators/stripe-verified";
import { CampaignPayoutsCard } from "@/features/payouts/components/admin/campaign-payouts-card";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { convertCents } from "@/lib/fx";
import { getLocale } from "@/lib/locale";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const [campaign, locale] = await Promise.all([
    getAdminCampaignWithRelations(id),
    getLocale(),
  ]);

  if (!campaign) {
    notFound();
  }

  const [brands, creatorsWithStripe] = await Promise.all([
    getAllBrands(),
    getCreatorsWithStripeAccounts(),
  ]);

  // Filter to only Stripe-verified creators
  const verifiedCreators: { id: string; name: string }[] = [];
  await Promise.allSettled(
    creatorsWithStripe.map(async (creator) => {
      if (!creator.stripeAccountId) return;
      try {
        const status = await getStripeAccountStatus(creator.stripeAccountId);
        if (deriveStripeVerified(status)) {
          verifiedCreators.push({ id: creator.id, name: creator.name });
        }
      } catch (e) {
        logger.error(
          { err: e, creatorId: creator.id },
          "Failed to check Stripe status for creator",
        );
      }
    }),
  );

  const isDraft = campaign.status === "draft";

  // Fetch payouts and invoice status for the Payouts tab
  const rawPayouts = await getPayoutsByCampaignId(id);
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];

  let invoicePaid = false;
  if (payouts.length > 0) {
    const invoice = await db.invoice.findFirst({
      where: { campaignId: id },
      select: { stripeInvoiceStatus: true },
    });
    if (invoice) {
      invoicePaid = invoice.stripeInvoiceStatus === "paid";
    }
  }

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />

      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 dark:bg-primary/15 dark:ring-primary/20">
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {campaign.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {campaign.name}
            </h1>
            <StatusBadge status={campaign.status} />
          </div>
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            <span>{campaign.brand?.organization.name || "No brand"}</span>
            <span className="text-border">·</span>
            <span>Created {formatDate(campaign.createdAt, { locale })}</span>
          </div>
        </div>
      </div>

      <AnimatedTabs defaultValue="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="line-items">
              Line items
              <TabCount>{campaign.lineItems.length}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="payouts">
              Payouts
              <TabCount>{payouts.length}</TabCount>
            </TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <EditCampaignForm
            initialData={campaign}
            brands={brands}
            platformFeeAmount={campaign.platformFeeAmount}
            lineItems={campaign.lineItems.map((li) => ({
              id: li.id,
              description: li.description,
              amount: li.amount,
              creatorId: li.creatorId,
              creator: {
                id: li.creator.id,
                organization: { name: li.creator.organization.name },
              },
            }))}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="line-items">
          <LineItemsCard
            campaignId={campaign.id}
            campaignCurrency={campaign.currency}
            platformFeeAmount={campaign.platformFeeAmount}
            lineItems={
              await Promise.all(
                campaign.lineItems.map(async (li) => {
                  const targetCurrency = li.creator.currency;
                  const estimatedAmount =
                    targetCurrency === campaign.currency
                      ? null
                      : await convertCents(
                          li.amount,
                          campaign.currency,
                          targetCurrency,
                        );
                  return {
                    id: li.id,
                    description: li.description,
                    amount: li.amount,
                    creatorId: li.creatorId,
                    creator: {
                      id: li.creator.id,
                      name: li.creator.organization.name,
                      currency: targetCurrency,
                    },
                    estimatedAmount,
                  };
                }),
              )
            }
            verifiedCreators={verifiedCreators}
            isDraft={isDraft}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="payouts">
          <CampaignPayoutsCard payouts={payouts} invoicePaid={invoicePaid} />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
