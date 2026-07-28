import { describe, expect, it } from "vitest";
import { toEnrichedInvoice, toEnrichedInvoices } from "./db";

type InvoiceRow = Parameters<typeof toEnrichedInvoice>[0];

const CREATED_AT = new Date("2026-03-01T10:00:00.000Z");

function buildInvoice(overrides: Record<string, unknown> = {}): InvoiceRow {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_stripe_1",
    createdAt: CREATED_AT,
    currency: "EUR",
    stripeInvoiceStatus: "paid",
    stripeInvoiceAmountDue: 120_000,
    stripeInvoiceAmountPaid: 120_000,
    stripeInvoicePaidAt: new Date("2026-03-05T09:00:00.000Z"),
    stripeInvoiceDueDate: new Date("2026-03-31T09:00:00.000Z"),
    stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
    stripeInvoicePdf: "https://invoice.stripe.com/i/abc.pdf",
    stripeInvoiceDescription: "Campaign: Spring",
    brand: {
      id: "brand_1",
      organization: { name: "Acme", slug: "acme" },
    },
    campaign: {
      id: "camp_1",
      name: "Spring",
      platformFeeAmount: 20_000,
      lineItems: [{ amount: 60_000 }, { amount: 40_000 }],
    },
    ...overrides,
  } as unknown as InvoiceRow;
}

describe("toEnrichedInvoice", () => {
  it("flattens the Prisma row into the enriched shape", () => {
    expect(toEnrichedInvoice(buildInvoice())).toEqual({
      id: "inv_1",
      stripeInvoiceId: "in_stripe_1",
      createdAt: CREATED_AT,
      brand: { id: "brand_1", name: "Acme", slug: "acme" },
      campaign: { id: "camp_1", name: "Spring", totalCents: 120_000 },
      amountDue: 120_000,
      amountPaid: 120_000,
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
          organization: { name: "Globex", slug: "globex" },
        },
      }),
    );
    expect(out.brand).toEqual({
      id: "brand_9",
      name: "Globex",
      slug: "globex",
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
              lineItems: [{ amount: 100 }, { amount: 200 }, { amount: 300 }],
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
              lineItems: [{ amount: 0 }],
            },
          }),
        ).campaign.totalCents,
      ).toBe(0);
    });

    it("handles a negative (credit) line item", () => {
      expect(
        toEnrichedInvoice(
          buildInvoice({
            campaign: {
              id: "c",
              name: "n",
              platformFeeAmount: 1_000,
              lineItems: [{ amount: 5_000 }, { amount: -2_000 }],
            },
          }),
        ).campaign.totalCents,
      ).toBe(4_000);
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
          lineItems: [{ amount: 900 }],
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
