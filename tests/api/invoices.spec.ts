import { expect, test } from "@playwright/test";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { type SessionCookie, signInAsAdmin } from "../helpers/auth";
import { prisma } from "../helpers/db";
import {
  type SeededBrand,
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
  uniqueSuffix,
} from "../helpers/seed";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await signInAsAdmin();
});

async function seedInvoice(
  brand: SeededBrand,
  stripeInvoiceStatus: string | null,
) {
  const { campaignId } = await seedCampaign(brand.brandId, []);
  const invoice = await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_${uniqueSuffix()}`,
      brandId: brand.brandId,
      campaignId,
      stripeInvoiceStatus,
    },
  });
  return { invoiceId: invoice.id, campaignId };
}

test.describe("GET /api/v0/invoices", () => {
  test("lists only the brand's own non-draft invoices with Stripe amounts", async ({
    request,
  }) => {
    const brand = await seedBrand();
    const otherBrand = await seedBrand();
    const paid = await seedInvoice(brand, "paid");
    await prisma.invoice.update({
      where: { id: paid.invoiceId },
      data: {
        stripeInvoiceNumber: "EGG-0042",
        stripeInvoiceAmountDue: 121_000,
        stripeInvoiceAmountPaid: 121_000,
        stripeInvoiceTax: 21_000,
        stripeInvoicePaidAt: new Date("2026-03-20T10:00:00.000Z"),
      },
    });
    const voided = await seedInvoice(brand, "void");
    await prisma.invoice.update({
      where: { id: voided.invoiceId },
      data: { stripeInvoiceVoidedAt: new Date("2026-03-21T10:00:00.000Z") },
    });
    await setCampaignStatus(voided.campaignId, "draft");
    await seedInvoice(brand, "draft");
    await seedInvoice(brand, null);
    await seedInvoice(otherBrand, "open");
    const key = await seedOrganizationApiKey(
      adminCookies,
      brand.organizationId,
    );

    const response = await request.get("/api/v0/invoices", {
      headers: bearer(key),
    });
    const body = await response.json();

    expect(response.status()).toBe(200);
    expect(body.nextCursor).toBeNull();
    expect(body.data.map((invoice: { id: string }) => invoice.id)).toEqual([
      voided.invoiceId,
      paid.invoiceId,
    ]);
    expect(body.data[0]).toMatchObject({
      status: "void",
      voidedAt: "2026-03-21T10:00:00.000Z",
      campaign: { id: voided.campaignId },
    });
    expect(body.data[1]).toMatchObject({
      status: "paid",
      number: "EGG-0042",
      amountDue: 121_000,
      amountPaid: 121_000,
      tax: 21_000,
      paidAt: "2026-03-20T10:00:00.000Z",
      campaign: { id: paid.campaignId },
    });
  });

  test("returns 404 for a creator key", async ({ request }) => {
    const creator = await seedCreator();
    const key = await seedOrganizationApiKey(
      adminCookies,
      creator.organizationId,
    );

    const response = await request.get("/api/v0/invoices", {
      headers: bearer(key),
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
  });

  test("appears in the OpenAPI document", async ({ request }) => {
    const doc = await (await request.get("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/invoices"]?.get;

    expect(operation.operationId).toBe("listInvoices");
    expect(
      operation.responses["200"].content["application/json"].schema,
    ).toEqual({ $ref: "#/components/schemas/InvoiceList" });
    expect(doc.components.schemas.Invoice.example).toMatchObject({
      status: "paid",
    });
  });
});
