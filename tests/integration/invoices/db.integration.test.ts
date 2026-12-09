import { describe, expect, it } from "vitest";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { prisma } from "../../helpers/db";
import { activeCampaignWithoutInvoice } from "./scenario";

describe("the latest brand invoice of a campaign", () => {
  it("is the newest row, even when an older row's status sorts first", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    const row = {
      brandId: seeded.brand.brandId,
      campaignId: seeded.campaign.campaignId,
      currency: "EUR",
    };
    await prisma.invoice.create({
      data: {
        ...row,
        stripeInvoiceId: "in_older",
        stripeInvoiceStatus: "open",
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    await prisma.invoice.create({
      data: {
        ...row,
        stripeInvoiceId: "in_newer",
        stripeInvoiceStatus: "void",
      },
    });

    expect(
      await getLatestInvoiceForCampaign(seeded.campaign.campaignId),
    ).toMatchObject({ stripeInvoiceId: "in_newer" });
  });
});
