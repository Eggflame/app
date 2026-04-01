import { describe, expect, it, vi, beforeEach } from "vitest";

// Mock dependencies before importing the module under test
vi.mock("@/lib/prisma", () => ({
  db: {
    campaign: {
      findUnique: vi.fn(),
    },
    invoice: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/features/invoices/stripe", () => ({
  createStripeInvoice: vi.fn(),
}));

vi.mock("@/features/invoices/db", () => ({
  createInvoiceRecord: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { db } from "@/lib/prisma";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { createInvoiceRecord } from "@/features/invoices/db";
import { maybeCreateCampaignInvoice } from "../campaign-invoice";

const mockFindUnique = vi.mocked(db.campaign.findUnique);
const mockCreateStripeInvoice = vi.mocked(createStripeInvoice);
const mockCreateInvoiceRecord = vi.mocked(createInvoiceRecord);

const baseCampaign = {
  id: "campaign-1",
  name: "Test Campaign",
  budget: 1000,
  brandId: "brand-1",
  creatorId: "creator-1",
  status: "draft" as const,
  brief: null,
  startDate: null,
  endDate: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  brand: {
    id: "brand-1",
    name: "Test Brand",
    slug: "test-brand",
    logo: null,
    type: "brand" as const,
    createdAt: new Date(),
    metadata: null,
    onboardingComplete: true,
    approvalStatus: "approved" as const,
    stripeCustomerId: "cus_123",
    stripeAccountId: null,
    billingAddress: null,
    taxId: null,
  },
  creator: {
    id: "creator-1",
    name: "Test Creator",
    slug: "test-creator",
    logo: null,
    type: "creator" as const,
    createdAt: new Date(),
    metadata: null,
    onboardingComplete: true,
    approvalStatus: "approved" as const,
    stripeCustomerId: null,
    stripeAccountId: "acct_456",
    billingAddress: null,
    taxId: null,
  },
};

describe("maybeCreateCampaignInvoice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates an invoice when all preconditions are met", async () => {
    mockFindUnique.mockResolvedValue(baseCampaign);
    mockCreateStripeInvoice.mockResolvedValue({ id: "inv_stripe_1" } as any);
    mockCreateInvoiceRecord.mockResolvedValue({ id: "inv_db_1" } as any);

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeTruthy();
    expect(result.reason).toBeUndefined();
    expect(mockCreateStripeInvoice).toHaveBeenCalledWith({
      stripeCustomerId: "cus_123",
      amountCents: 100000,
      description: "Invoice for campaign: Test Campaign",
      draftOnly: true, // default is draft
    });
    expect(mockCreateInvoiceRecord).toHaveBeenCalledWith({
      stripeInvoiceId: "inv_stripe_1",
      brandId: "brand-1",
      creatorId: "creator-1",
      campaignId: "campaign-1",
      platformFeeRate: 15,
    });
  });

  it("passes draftOnly: false when autoFinalize is true", async () => {
    mockFindUnique.mockResolvedValue(baseCampaign);
    mockCreateStripeInvoice.mockResolvedValue({ id: "inv_stripe_1" } as any);
    mockCreateInvoiceRecord.mockResolvedValue({ id: "inv_db_1" } as any);

    await maybeCreateCampaignInvoice("campaign-1", { autoFinalize: true });

    expect(mockCreateStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ draftOnly: false }),
    );
  });

  it("returns null when campaign not found", async () => {
    mockFindUnique.mockResolvedValue(null);

    const result = await maybeCreateCampaignInvoice("missing");

    expect(result.invoice).toBeNull();
    expect(result.reason).toBe("Campaign not found");
  });

  it("returns null when budget is 0", async () => {
    mockFindUnique.mockResolvedValue({ ...baseCampaign, budget: 0 });

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeNull();
    expect(result.reason).toContain("budget");
  });

  it("returns null when budget is null", async () => {
    mockFindUnique.mockResolvedValue({ ...baseCampaign, budget: null });

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeNull();
    expect(result.reason).toContain("budget");
  });

  it("returns null when no creator assigned", async () => {
    mockFindUnique.mockResolvedValue({
      ...baseCampaign,
      creator: null,
      creatorId: null,
    });

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeNull();
    expect(result.reason).toContain("creator");
  });

  it("returns null when brand has no Stripe customer", async () => {
    mockFindUnique.mockResolvedValue({
      ...baseCampaign,
      brand: { ...baseCampaign.brand, stripeCustomerId: null },
    });

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeNull();
    expect(result.reason).toContain("Stripe customer");
  });

  it("returns null when creator has no Stripe account", async () => {
    mockFindUnique.mockResolvedValue({
      ...baseCampaign,
      creator: { ...baseCampaign.creator, stripeAccountId: null },
    });

    const result = await maybeCreateCampaignInvoice("campaign-1");

    expect(result.invoice).toBeNull();
    expect(result.reason).toContain("Stripe account");
  });

  it("converts budget to cents correctly", async () => {
    mockFindUnique.mockResolvedValue({ ...baseCampaign, budget: 49.99 });
    mockCreateStripeInvoice.mockResolvedValue({ id: "inv_1" } as any);
    mockCreateInvoiceRecord.mockResolvedValue({ id: "db_1" } as any);

    await maybeCreateCampaignInvoice("campaign-1");

    expect(mockCreateStripeInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 4999 }),
    );
  });
});
