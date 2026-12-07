import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { notArchivedCampaign } from "@/features/campaigns/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-11-05T09:00:00.000Z");

describe("adminSetCampaignArchivedAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(db.campaign.updateMany, { count: 1 });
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
      expect(db.campaign.updateMany).toHaveBeenCalledWith({
        where: {
          id: "cmp_1",
          status: { not: "draft" },
          ...notArchivedCampaign,
        },
        data: { archivedAt: NOW },
      });
    },
  );

  it("unarchives a campaign by clearing archivedAt", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      status: "completed",
      archivedAt: NOW,
    });
    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: false,
    });

    expect(result).toEqual({ data: { id: "cmp_1", archivedAt: null } });
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: { not: "draft" } },
      data: { archivedAt: null },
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
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("rejects an unknown campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_missing",
      archived: true,
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("Archive then Undo clears the stamp that archive set", async () => {
    resolve(db.campaign.findUnique, { id: "cmp_1", status: "active" });
    const archived = await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: true,
    });
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      status: "active",
      archivedAt: NOW,
    });

    await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: false,
      archivedAt: archived?.data?.archivedAt as Date,
    });

    expect(db.campaign.updateMany).toHaveBeenLastCalledWith({
      where: { id: "cmp_1", status: { not: "draft" }, archivedAt: NOW },
      data: { archivedAt: null },
    });
  });

  it.each([
    [true, "Campaign is already archived"],
    [false, "changed since it was archived"],
  ])(
    "refuses when another call won the race (archived: %s)",
    async (archived, message) => {
      resolve(db.campaign.findUnique, {
        id: "cmp_1",
        status: "active",
        archivedAt: archived ? null : NOW,
      });
      resolve(db.campaign.updateMany, { count: 0 });

      const result = await adminSetCampaignArchivedAction({
        campaignId: "cmp_1",
        archived,
        ...(!archived && { archivedAt: NOW }),
      });

      expect(result?.serverError).toContain(message);
    },
  );
});
