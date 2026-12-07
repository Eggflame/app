import { expect, test } from "@playwright/test";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { adminSession, type SessionCookie } from "../helpers/auth";
import { prisma } from "../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
  uniqueSuffix,
} from "../helpers/seed";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await adminSession();
});

async function seedSharedCampaign() {
  const brand = await seedBrand();
  const first = await seedCreator();
  const second = await seedCreator();
  const campaign = await seedCampaign(brand.brandId, [
    { creatorId: first.creatorId },
    { creatorId: first.creatorId },
    { creatorId: second.creatorId },
  ]);
  await setCampaignStatus(campaign.campaignId, "active");
  return { brand, first, second, campaign };
}

function seedPayout(campaignId: string, lineItemId: string) {
  return prisma.payout.create({ data: { campaignId, lineItemId } });
}

test.describe("GET /api/v0/payouts", () => {
  test("includes the self-billed invoice number and PDF link when one exists", async ({
    request,
  }) => {
    const { first, campaign } = await seedSharedCampaign();
    const [billedLine, unbilledLine] = campaign.lineItemIds;
    const billed = await seedPayout(campaign.campaignId, billedLine);
    await prisma.selfBilledInvoice.create({
      data: {
        stripeInvoiceId: `in_${uniqueSuffix()}`,
        stripeAccountId: `acct_${uniqueSuffix()}`,
        payoutId: billed.id,
        campaignId: campaign.campaignId,
        creatorId: first.creatorId,
        stripeInvoiceNumber: "SB-0007",
        stripeInvoicePdf: "https://pay.stripe.com/invoice/sb/pdf",
      },
    });
    const unbilled = await seedPayout(campaign.campaignId, unbilledLine);
    const key = await seedOrganizationApiKey(
      adminCookies,
      first.organizationId,
    );

    const body = await (
      await request.get("/api/v0/payouts", { headers: bearer(key) })
    ).json();

    expect(body.data).toEqual([
      expect.objectContaining({ id: unbilled.id, selfBilledInvoice: null }),
      expect.objectContaining({
        id: billed.id,
        selfBilledInvoice: {
          number: "SB-0007",
          pdfUrl: "https://pay.stripe.com/invoice/sb/pdf",
        },
      }),
    ]);
  });
});
