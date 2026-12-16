import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));
vi.mock("@/features/campaigns/db", () => ({
  getAdminCampaignById: vi.fn(),
  setCampaignArchivedAt: vi.fn(),
}));

import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import {
  getAdminCampaignById,
  setCampaignArchivedAt,
} from "@/features/campaigns/db";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getAdminCampaignById, { id: "cmp_1", status: "active" });
  resolve(setCampaignArchivedAt, 1);
});

describe("adminSetCampaignArchivedAction", () => {
  it("keeps the campaign unarchived and logs when reconcile throws", async () => {
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("stripe down"));

    const result = await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: false,
    });

    expect(result).toEqual({ data: { id: "cmp_1", archivedAt: null } });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_1" }),
      "Unarchived campaign could not be reconciled",
    );
  });

  it("does not reconcile on archive", async () => {
    await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: true,
    });

    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("does not reconcile when the unarchive changed nothing", async () => {
    resolve(setCampaignArchivedAt, 0);

    await adminSetCampaignArchivedAction({
      campaignId: "cmp_1",
      archived: false,
    });

    expect(reconcileCampaign).not.toHaveBeenCalled();
  });
});
