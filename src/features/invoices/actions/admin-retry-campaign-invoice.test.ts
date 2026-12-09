import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/activate", () => ({
  issueCampaignInvoice: vi.fn(),
}));

import { issueCampaignInvoice } from "@/features/campaigns/activate";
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
});
