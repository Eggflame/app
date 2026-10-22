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
  test("lists only the creator's own payouts with Stripe transfer values", async ({
    request,
  }) => {
    const { first, campaign } = await seedSharedCampaign();
    const [releasedLine, pendingLine, otherLine] = campaign.lineItemIds;
    const released = await prisma.payout.create({
      data: {
        campaignId: campaign.campaignId,
        lineItemId: releasedLine,
        stripeTransferId: `tr_${uniqueSuffix()}`,
        stripeTransferAmount: 50_000,
        stripeTransferCurrency: "eur",
        creatorCurrencyAmount: 54_120,
        creatorCurrency: "usd",
      },
    });
    const pending = await seedPayout(campaign.campaignId, pendingLine);
    const other = await seedPayout(campaign.campaignId, otherLine);
    const key = await seedOrganizationApiKey(
      adminCookies,
      first.organizationId,
    );

    const response = await request.get("/api/v0/payouts", {
      headers: bearer(key),
    });
    const body = await response.json();

    expect(response.status()).toBe(200);
    expect(body.nextCursor).toBeNull();
    expect(body.data.map((payout: { id: string }) => payout.id)).toEqual([
      pending.id,
      released.id,
    ]);
    expect(body.data.map((payout: { id: string }) => payout.id)).not.toContain(
      other.id,
    );
    expect(body.data[0]).toMatchObject({
      status: "pending",
      transferAmount: null,
      transferCurrency: null,
      landedAmount: null,
      landedCurrency: null,
      campaign: { id: campaign.campaignId },
    });
    expect(body.data[1]).toMatchObject({
      status: "released",
      transferAmount: 50_000,
      transferCurrency: "eur",
      landedAmount: 54_120,
      landedCurrency: "usd",
      campaign: { id: campaign.campaignId },
    });
  });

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

  test("returns 404 for a brand key", async ({ request }) => {
    const brand = await seedBrand();
    const key = await seedOrganizationApiKey(
      adminCookies,
      brand.organizationId,
    );

    const response = await request.get("/api/v0/payouts", {
      headers: bearer(key),
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
  });

  test("appears in the OpenAPI document", async ({ request }) => {
    const doc = await (await request.get("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/payouts"]?.get;

    expect(operation.operationId).toBe("listPayouts");
    expect(
      operation.responses["200"].content["application/json"].schema,
    ).toEqual({ $ref: "#/components/schemas/PayoutList" });
    expect(doc.components.schemas.Payout.example).toMatchObject({
      status: "released",
    });
  });
});
