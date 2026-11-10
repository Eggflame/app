import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { notArchivedCampaign } from "@/features/campaigns/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  deleteInvoicesByCampaignId,
  getDraftInvoicesForCampaign,
  getInvoiceSummaryByCampaignId,
  getInvoicesOfUnarchivedCampaigns,
  getLiveInvoiceForCampaign,
  getVoidedInvoicesForCampaign,
  toEnrichedInvoice,
  toEnrichedInvoices,
} from "./db";

type InvoiceRow = Parameters<typeof toEnrichedInvoice>[0];

const CREATED_AT = new Date("2026-03-01T10:00:00.000Z");

function lineItem(
  id: string,
  amount: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    description: `Line item ${id}`,
    amount,
    creator: { id: `creator_${id}`, organization: { name: `Creator ${id}` } },
    ...overrides,
  };
}

function buildInvoice(overrides: Record<string, unknown> = {}): InvoiceRow {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_stripe_1",
    stripeInvoiceNumber: "FAKE-1234",
    createdAt: CREATED_AT,
    currency: "EUR",
    stripeInvoiceStatus: "paid",
    stripeInvoiceAmountDue: 120_000,
    stripeInvoiceAmountPaid: 120_000,
    stripeInvoiceTax: null,
    stripeInvoicePaidAt: new Date("2026-03-05T09:00:00.000Z"),
    stripeInvoiceDueDate: new Date("2026-03-31T09:00:00.000Z"),
    stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
    stripeInvoicePdf: "https://invoice.stripe.com/i/abc.pdf",
    stripeInvoiceDescription: "Campaign: Spring",
    brand: {
      id: "brand_1",
      organizationId: "org_1",
      organization: { name: "Acme", slug: "acme" },
    },
    campaign: {
      id: "camp_1",
      name: "Spring",
      platformFeeAmount: 20_000,
      lineItems: [lineItem("a", 60_000), lineItem("b", 40_000)],
    },
    ...overrides,
  } as unknown as InvoiceRow;
}

describe("toEnrichedInvoice", () => {
  it("flattens the Prisma row into the enriched shape", () => {
    expect(toEnrichedInvoice(buildInvoice())).toEqual({
      id: "inv_1",
      stripeInvoiceId: "in_stripe_1",
      invoiceNumber: "FAKE-1234",
      createdAt: CREATED_AT,
      brand: {
        id: "brand_1",
        organizationId: "org_1",
        name: "Acme",
        slug: "acme",
      },
      campaign: {
        id: "camp_1",
        name: "Spring",
        totalCents: 120_000,
        creatorVatCents: 0,
        platformFeeCents: 20_000,
      },
      lineItems: [
        {
          id: "a",
          description: "Line item a",
          amountCents: 60_000,
          creatorId: "creator_a",
          creatorName: "Creator a",
        },
        {
          id: "b",
          description: "Line item b",
          amountCents: 40_000,
          creatorId: "creator_b",
          creatorName: "Creator b",
        },
      ],
      amountDue: 120_000,
      amountPaid: 120_000,
      taxCents: null,
      currency: "EUR",
      status: "paid",
      hostedInvoiceUrl: "https://invoice.stripe.com/i/abc",
      invoicePdf: "https://invoice.stripe.com/i/abc.pdf",
      paidAt: new Date("2026-03-05T09:00:00.000Z"),
      dueDate: new Date("2026-03-31T09:00:00.000Z"),
      description: "Campaign: Spring",
    });
  });

  it("lifts the brand name and slug off the linked organization", () => {
    const out = toEnrichedInvoice(
      buildInvoice({
        brand: {
          id: "brand_9",
          organizationId: "org_9",
          organization: { name: "Globex", slug: "globex" },
        },
      }),
    );
    expect(out.brand).toEqual({
      id: "brand_9",
      organizationId: "org_9",
      name: "Globex",
      slug: "globex",
    });
  });

  it("coalesces a null invoice number to null", () => {
    expect(
      toEnrichedInvoice(buildInvoice({ stripeInvoiceNumber: null }))
        .invoiceNumber,
    ).toBeNull();
  });

  describe("lineItems", () => {
    it("maps id, description, amount and the creator's name off each line item", () => {
      const out = toEnrichedInvoice(
        buildInvoice({
          campaign: {
            id: "c",
            name: "n",
            platformFeeAmount: 0,
            lineItems: [
              {
                id: "li_1",
                description: "Reel + 2 stories",
                amount: 45_000,
                creator: {
                  id: "creator_1",
                  organization: { name: "Jane Creator" },
                },
              },
            ],
          },
        }),
      );
      expect(out.lineItems).toEqual([
        {
          id: "li_1",
          description: "Reel + 2 stories",
          amountCents: 45_000,
          creatorId: "creator_1",
          creatorName: "Jane Creator",
        },
      ]);
    });

    it("is an empty array when the campaign has no line items", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 5_000,
              lineItems: [],
            },
          }),
        ).lineItems,
      ).toEqual([]);
    });
  });

  describe("campaign.totalCents", () => {
    it("sums line items and adds the platform fee", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 1_234,
              lineItems: [
                lineItem("a", 100),
                lineItem("b", 200),
                lineItem("c", 300),
              ],
            },
          }),
        ).campaign.totalCents,
      ).toBe(1_834);
    });

    it("is just the platform fee when there are no line items", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 5_000,
              lineItems: [],
            },
          }),
        ).campaign.totalCents,
      ).toBe(5_000);
    });

    it("is zero when both the fee and line items are zero", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 0,
              lineItems: [lineItem("a", 0)],
            },
          }),
        ).campaign.totalCents,
      ).toBe(0);
    });

    it("adds the creator VAT of a Dutch business creator", () => {
      const out = toEnrichedInvoice(
        buildInvoice({
          campaign: {
            id: "c",
            name: "n",
            platformFeeAmount: 1_000,
            lineItems: [
              lineItem("a", 10_000, {
                creator: {
                  id: "creator_a",
                  organization: { name: "Creator a" },
                  taxIdTypes: ["nl_kvk", "nl_vat"],
                  taxCountry: "NL",
                },
              }),
              lineItem("b", 5_000),
            ],
          },
        }),
      );
      expect(out.campaign.creatorVatCents).toBe(2_100);
      expect(out.campaign.totalCents).toBe(18_100);
    });

    it("handles a negative (credit) line item", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 1_000,
              lineItems: [lineItem("a", 5_000), lineItem("b", -2_000)],
            },
          }),
        ).campaign.totalCents,
      ).toBe(4_000);
    });
  });

  describe("campaign.platformFeeCents", () => {
    it("mirrors the campaign's platformFeeAmount verbatim", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 7_500,
              lineItems: [],
            },
          }),
        ).campaign.platformFeeCents,
      ).toBe(7_500);
    });
  });

  describe("nullable Stripe mirror fields", () => {
    it("coalesces null amounts to 0", () => {
      const out = toEnrichedInvoice(
        buildInvoice({
          stripeInvoiceAmountDue: null,
          stripeInvoiceAmountPaid: null,
        }),
      );
      expect(out.amountDue).toBe(0);
      expect(out.amountPaid).toBe(0);
    });

    it("keeps a real zero amount as zero", () => {
      const out = toEnrichedInvoice(
        buildInvoice({ stripeInvoiceAmountDue: 0, stripeInvoiceAmountPaid: 0 }),
      );
      expect(out.amountDue).toBe(0);
      expect(out.amountPaid).toBe(0);
    });

    it("coalesces a null tax to null, keeping a real zero as zero", () => {
      expect(
        toEnrichedInvoice(buildInvoice({ stripeInvoiceTax: null })).taxCents,
      ).toBeNull();
      expect(
        toEnrichedInvoice(buildInvoice({ stripeInvoiceTax: 0 })).taxCents,
      ).toBe(0);
      expect(
        toEnrichedInvoice(buildInvoice({ stripeInvoiceTax: 2_100 })).taxCents,
      ).toBe(2_100);
    });

    it("coalesces a null status to 'unknown'", () => {
      expect(
        toEnrichedInvoice(buildInvoice({ stripeInvoiceStatus: null })).status,
      ).toBe("unknown");
    });

    it("keeps an empty-string status as an empty string (?? not ||)", () => {
      expect(
        toEnrichedInvoice(buildInvoice({ stripeInvoiceStatus: "" })).status,
      ).toBe("");
    });

    it("coalesces null urls, dates and description to null", () => {
      const out = toEnrichedInvoice(
        buildInvoice({
          stripeInvoiceHostedUrl: null,
          stripeInvoicePdf: null,
          stripeInvoicePaidAt: null,
          stripeInvoiceDueDate: null,
          stripeInvoiceDescription: null,
        }),
      );
      expect(out.hostedInvoiceUrl).toBeNull();
      expect(out.invoicePdf).toBeNull();
      expect(out.paidAt).toBeNull();
      expect(out.dueDate).toBeNull();
      expect(out.description).toBeNull();
    });

    it("forwards the row currency without coalescing", () => {
      expect(
        toEnrichedInvoice(buildInvoice({ currency: "USD" })).currency,
      ).toBe("USD");
    });
  });
});

describe("toEnrichedInvoices", () => {
  it("maps every row and preserves order", () => {
    const out = toEnrichedInvoices([
      buildInvoice({ id: "a" }),
      buildInvoice({ id: "b" }),
      buildInvoice({ id: "c" }),
    ]);
    expect(out.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("returns an empty array for an empty input", () => {
    expect(toEnrichedInvoices([])).toEqual([]);
  });

  it("enriches each row independently", () => {
    const [first, second] = toEnrichedInvoices([
      buildInvoice({
        campaign: {
          id: "c1",
          name: "One",
          platformFeeAmount: 100,
          lineItems: [lineItem("a", 900)],
        },
      }),
      buildInvoice({
        stripeInvoiceStatus: null,
        campaign: {
          id: "c2",
          name: "Two",
          platformFeeAmount: 0,
          lineItems: [],
        },
      }),
    ]);
    expect(first.campaign.totalCents).toBe(1_000);
    expect(second.campaign.totalCents).toBe(0);
    expect(second.status).toBe("unknown");
  });
});

describe("getInvoicesOfUnarchivedCampaigns", () => {
  it("leaves out the invoices of archived campaigns", async () => {
    resolve(db.invoice.findMany, []);

    await getInvoicesOfUnarchivedCampaigns();

    expect(db.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { campaign: notArchivedCampaign },
        orderBy: { createdAt: "desc" },
      }),
    );
  });
});

describe("campaign invoice reads", () => {
  it("takes the newest invoice for the campaign summary, not the first ever issued", async () => {
    resolve(db.invoice.findFirst, { id: "inv_2" });

    await getInvoiceSummaryByCampaignId("cmp_1");

    expect(db.invoice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { campaignId: "cmp_1" },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("lists only the void rows, newest first", async () => {
    resolve(db.invoice.findMany, []);

    await getVoidedInvoicesForCampaign("cmp_1");

    expect(db.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { campaignId: "cmp_1", stripeInvoiceStatus: "void" },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("takes the newest non-void invoice for the campaign", async () => {
    resolve(db.invoice.findFirst, { id: "inv_3" });

    await getLiveInvoiceForCampaign("cmp_1");

    expect(db.invoice.findFirst).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1", NOT: { stripeInvoiceStatus: "void" } },
      orderBy: { createdAt: "desc" },
    });
  });

  it("lists only draft rows with just id and stripeInvoiceId", async () => {
    resolve(db.invoice.findMany, []);

    await getDraftInvoicesForCampaign("cmp_1");

    expect(db.invoice.findMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1", stripeInvoiceStatus: "draft" },
      select: { id: true, stripeInvoiceId: true },
    });
  });

  it("deletes every invoice row for the campaign", async () => {
    resolve(db.invoice.deleteMany, { count: 2 });

    await deleteInvoicesByCampaignId("cmp_1");

    expect(db.invoice.deleteMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
    });
  });
});
