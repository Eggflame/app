import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-11-05T09:00:00.000Z");

describe("adminSetCampaignArchivedAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(db.campaign.update, { id: "cmp_1", archivedAt: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["active", "completed", "cancelled"])(
    "archives a %s campaign by stamping archivedAt",
    async (status) => {
      resolve(db.campaign.findUnique, { id: "cmp_1", status });

      const result = await adminSetCampaignArchivedAction({
        campaignId: "cmp_1",
        archived: true,
      });

      expect(result).toEqual({ data: { id: "cmp_1", archivedAt: NOW } });
      expect(db.campaign.update).toHaveBeenCalledWith({
        where: { id: "cmp_1" },
        data: { archivedAt: NOW },
        select: { id: true, archivedAt: true },
      });
    },
  );

  it("unarchives a campaign by clearing archivedAt", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      status: "completed",
      archivedAt: NOW,
    });
    resolve(db.campaign.update, { id: "cmp_1", archivedAt: null });

    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: false,
    });

    expect(result).toEqual({ data: { id: "cmp_1", archivedAt: null } });
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { archivedAt: null },
      select: { id: true, archivedAt: true },
    });
  });

  it("refuses to archive a draft and changes nothing", async () => {
    resolve(db.campaign.findUnique, { id: "cmp_1", status: "draft" });

    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: true,
    });

    expect(result).toEqual({
      serverError: "Drafts cannot be archived. Delete them instead.",
    });
    expect(db.campaign.update).not.toHaveBeenCalled();
  });

  it("rejects an unknown campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_missing",
      archived: true,
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.update).not.toHaveBeenCalled();
  });
});
