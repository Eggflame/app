import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/activate", () => ({
  issueCampaignInvoice: vi.fn(),
}));

import { issueCampaignInvoice } from "@/features/campaigns/activate";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions/admin-retry-campaign-invoice";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-07-28T10:00:00.000Z");

function setCampaign(
  overrides: Partial<{
    status: string;
    archivedAt: Date | null;
    paymentTermsDays: number | null;
    brand: { stripeCustomerId: string | null; paymentTerms: number | null };
  }> = {},
) {
  resolve(db.campaign.findUnique, {
    id: "cmp_1",
    status: "active",
    archivedAt: null,
    brandId: "brand_1",
    paymentTermsDays: null,
    brand: {
      stripeCustomerId: "cus_1",
      paymentTerms: null,
    },
    lineItems: [],
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW });
  setCampaign();
  resolve(db.invoice.findFirst, null);
  resolve(issueCampaignInvoice, {
    kind: "issued",
    invoice: { id: "inv_1", stripeInvoiceId: "in_1" },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("adminRetryCampaignInvoiceAction", () => {
  it("rejects an empty campaign id at the schema boundary", async () => {
    const result = await adminRetryCampaignInvoiceAction({ campaignId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.campaign.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_x",
    });

    expect(result?.serverError).toBe("Campaign not found");
    expect(issueCampaignInvoice).not.toHaveBeenCalled();
  });

  it("refuses draft campaigns and points to activation instead", async () => {
    setCampaign({ status: "draft" });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe(
      "Activate the campaign to create its invoice",
    );
    expect(db.invoice.findFirst).not.toHaveBeenCalled();
    expect(issueCampaignInvoice).not.toHaveBeenCalled();
  });

  it.each([
    ["cancelled", { status: "cancelled" }],
    ["archived", { archivedAt: new Date("2026-07-01T00:00:00.000Z") }],
  ])(
    "refuses a %s campaign before any invoice work",
    async (_label, overrides) => {
      setCampaign(overrides);

      const result = await adminRetryCampaignInvoiceAction({
        campaignId: "cmp_1",
      });

      expect(result?.serverError).toBe(LOCKED_CAMPAIGN_MESSAGE);
      expect(db.invoice.findFirst).not.toHaveBeenCalled();
      expect(issueCampaignInvoice).not.toHaveBeenCalled();
    },
  );

  it("refuses when the campaign already has an invoice", async () => {
    resolve(db.invoice.findFirst, {
      id: "inv_existing",
    });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe("Campaign already has an invoice");
    expect(db.invoice.findFirst).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
      orderBy: { createdAt: "desc" },
    });
    expect(issueCampaignInvoice).not.toHaveBeenCalled();
  });

  it("issues the invoice through the shared activation step and reports its id", async () => {
    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.data).toEqual({ id: "inv_1" });
    expect(issueCampaignInvoice).toHaveBeenCalledWith(
      "cmp_1",
      addDays(NOW, 30),
    );
    expect(logger.info).toHaveBeenCalledWith(
      { campaignId: "cmp_1", invoiceId: "inv_1" },
      "Campaign invoice retried",
    );
  });

  it("uses the brand's payment terms for the due date", async () => {
    setCampaign({
      brand: { stripeCustomerId: "cus_1", paymentTerms: 14 },
    });

    await adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" });

    expect(issueCampaignInvoice).toHaveBeenCalledWith(
      "cmp_1",
      addDays(NOW, 14),
    );
  });

  it("prefers the campaign's payment terms over the brand's", async () => {
    setCampaign({
      paymentTermsDays: 7,
      brand: { stripeCustomerId: "cus_1", paymentTerms: 14 },
    });

    await adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" });

    expect(issueCampaignInvoice).toHaveBeenCalledWith("cmp_1", addDays(NOW, 7));
  });

  it("surfaces the reason issueCampaignInvoice fails with", async () => {
    resolve(issueCampaignInvoice, {
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe(
      "Brand does not have a Stripe customer set up",
    );
  });

  it("rethrows when issueCampaignInvoice throws", async () => {
    vi.mocked(issueCampaignInvoice).mockRejectedValue(new Error("db down"));

    await expect(
      adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" }),
    ).rejects.toThrow("db down");
  });
});
