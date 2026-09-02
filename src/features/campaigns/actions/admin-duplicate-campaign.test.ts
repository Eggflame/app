import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminDuplicateCampaignAction } from "@/features/campaigns/actions/admin-duplicate-campaign";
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
  });

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.create).not.toHaveBeenCalled();
  });

  it("creates a draft copy with a suffixed name, the line items, fee and brief", async () => {
    const result = await adminDuplicateCampaignAction({ id: "cmp_1" });

    expect(result).toMatchObject({ data: { campaign: { id: "cmp_2" } } });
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
                deliverable: { create: { description: "Reel" } },
              },
              {
                description: "Story",
                amount: 5_000,
                creatorId: "crt_2",
                deliverable: { create: { description: "Story" } },
              },
            ],
          },
        }),
      }),
    );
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
});
