import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

vi.mock("@/features/campaigns/draft-invoice", () => ({
  ensureDraftInvoice: vi.fn(),
  isStripeDraftInvoiceError: vi.fn(() => false),
}));

import { redirect } from "next/navigation";
import { adminDuplicateCampaignAction } from "@/features/campaigns/actions/admin-duplicate-campaign";
import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

function sourceCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    name: "Spring Drop",
    brief: "Promote the spring line",
    referenceId: "PO-9",
    internalNotes: "Handle with care",
    status: "active",
    brandId: "brd_1",
    currency: "EUR",
    platformFeeAmount: 1_250,
    platformFeePercent: null,
    paymentTermsDays: null,
    brand: { stripeCustomerId: "cus_1" },
    lineItems: [
      {
        id: "li_1",
        description: "Reel",
        amount: 10_000,
        creatorId: "crt_1",
      },
      {
        id: "li_2",
        description: "Story",
        amount: 5_000,
        creatorId: "crt_2",
      },
    ],
    ...overrides,
  };
}

describe("adminDuplicateCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.campaign.findUnique, sourceCampaign());
    resolve(db.brand.findUniqueOrThrow, { currency: "EUR" });
    resolve(db.campaign.create, { id: "cmp_2", name: "Spring Drop (copy)" });
    resolve(db.campaign.delete, {});
    resolve(ensureDraftInvoice, {
      kind: "synced",
      invoice: { id: "inv_1", stripeInvoiceId: "in_1" },
    });
  });

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.create).not.toHaveBeenCalled();
  });

  it("rejects a source brand without a Stripe customer, before creating anything", async () => {
    resolve(
      db.campaign.findUnique,
      sourceCampaign({ brand: { stripeCustomerId: null } }),
    );

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({
      serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(db.campaign.create).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("duplicating a campaign with an amount above the limit is refused", async () => {
    resolve(
      db.campaign.findUnique,
      sourceCampaign({
        lineItems: [
          {
            id: "li_1",
            description: "Reel",
            amount: 100_000_000,
            creatorId: "crt_1",
          },
        ],
      }),
    );

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({
      serverError: "Line 1 amount can be at most 999,999.99",
    });
    expect(db.campaign.create).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the invoice total with brand VAT",
      {
        brand: { stripeCustomerId: "cus_1", billingAddress: { country: "NL" } },
        lineItems: [
          {
            id: "li_1",
            description: "Reel",
            amount: 90_000_000,
            creatorId: "crt_1",
          },
        ],
      },
      "Invoice total can be at most 999,999.99",
    ],
    [
      "a stored fee that no longer matches its percentage",
      { platformFeeAmount: 100_000_000, platformFeePercent: 25 },
      "Platform fee can be at most 999,999.99",
    ],
  ])(
    "refuses a duplicate over the limit through %s, before creating anything",
    async (_name, overrides, message) => {
      resolve(db.campaign.findUnique, sourceCampaign(overrides));

      const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

      expect(result).toEqual({ serverError: message });
      expect(db.campaign.create).not.toHaveBeenCalled();
    },
  );

  it("creates a draft copy with a suffixed name, the line items, fee and brief", async () => {
    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Spring Drop (copy)",
          brief: "Promote the spring line",
          status: "draft",
          brandId: "brd_1",
          currency: "EUR",
          platformFeeAmount: 1_250,
          lineItems: {
            create: [
              {
                description: "Reel",
                amount: 10_000,
                creatorId: "crt_1",
                deliverable: { create: { description: "" } },
              },
              {
                description: "Story",
                amount: 5_000,
                creatorId: "crt_2",
                deliverable: { create: { description: "" } },
              },
            ],
          },
        }),
      }),
    );
    expect(ensureDraftInvoice).toHaveBeenCalledOnce();
  });

  it("shortens a long source name so the copy fits the name limit", async () => {
    resolve(db.campaign.findUnique, sourceCampaign({ name: "a".repeat(120) }));

    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: `${"a".repeat(113)} (copy)` }),
      }),
    );
  });

  it("copies the platform fee percentage", async () => {
    resolve(
      db.campaign.findUnique,
      sourceCampaign({ platformFeeAmount: 3_750, platformFeePercent: 25 }),
    );

    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platformFeeAmount: 3_750,
          platformFeePercent: 25,
        }),
      }),
    );
  });

  it("copies the campaign's payment terms", async () => {
    resolve(db.campaign.findUnique, sourceCampaign({ paymentTermsDays: 14 }));

    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentTermsDays: 14 }),
      }),
    );
  });

  it("redirects to the copy after it is created", async () => {
    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(redirect).toHaveBeenCalledWith("/admin/campaigns/cmp_2");
  });

  it("leaves referenceId and internalNotes empty on the copy", async () => {
    await adminDuplicateCampaignAction({ id: "cmp_1" });

    const call = vi.mocked(db.campaign.create).mock.calls[0]?.[0];
    expect(call?.data).toHaveProperty("referenceId", undefined);
    expect(call?.data).toHaveProperty("internalNotes", undefined);
  });

  it("copies a campaign with no brief and no platform fee", async () => {
    resolve(
      db.campaign.findUnique,
      sourceCampaign({ brief: null, platformFeeAmount: 0, lineItems: [] }),
    );

    await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          brief: undefined,
          platformFeeAmount: 0,
        }),
      }),
    );
  });

  it("rolls back the copy when ensureDraftInvoice reports a failure", async () => {
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({
      serverError: "Total amount must be greater than 0",
    });
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_2" },
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("rolls back the copy and maps the message when ensureDraftInvoice throws a Stripe error", async () => {
    vi.mocked(ensureDraftInvoice).mockRejectedValue(
      new Error("Stripe could not save the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({
      serverError: "Stripe could not save the draft invoice: Stripe is down",
    });
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_2" },
    });
  });
});
