import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/campaigns/actions", () => ({
  adminSetCampaignArchivedAction: vi.fn(),
}));
vi.mock("@/features/deliverables/actions", () => ({
  adminUnapproveDeliverableAction: vi.fn(),
}));

import { toast } from "sonner";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions";
import { adminUnapproveDeliverableAction } from "@/features/deliverables/actions";
import { resolve } from "@/test/helpers";
import { approvedToast, archivedToast } from "./undo-toasts";

const AT = new Date("2026-11-05T09:00:00.000Z");

async function clickUndo() {
  const options = vi.mocked(toast.success).mock.calls[0]?.[1];
  expect(options).toMatchObject({
    duration: 10_000,
    action: { label: "Undo" },
  });
  const action = options?.action as unknown as { onClick: () => Promise<void> };
  await action.onClick();
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("approvedToast", () => {
  const approval = {
    deliverableId: "del_1",
    creatorName: "Marcus Lee",
    approvedAt: AT,
    transferFired: false,
  };

  it("offers Undo for 10 seconds that reverts that approval", async () => {
    resolve(adminUnapproveDeliverableAction, { data: { status: "pending" } });
    approvedToast(approval);

    await clickUndo();

    expect(adminUnapproveDeliverableAction).toHaveBeenCalledWith({
      deliverableId: "del_1",
      approvedAt: AT,
    });
    expect(toast.success).toHaveBeenLastCalledWith(
      "Reverted Marcus Lee's deliverable to pending",
    );
  });

  it("offers no Undo when the approval already released the payout", () => {
    approvedToast({ ...approval, transferFired: true });

    expect(vi.mocked(toast.success).mock.calls).toEqual([
      ["Approved Marcus Lee's deliverable"],
    ]);
  });

  it("shows why the server refused the Undo", async () => {
    resolve(adminUnapproveDeliverableAction, {
      serverError: "This payout has already been released",
    });
    approvedToast(approval);

    await clickUndo();

    expect(toast.error).toHaveBeenCalledWith(
      "This payout has already been released",
    );
  });
});

describe("archivedToast", () => {
  it("offers Undo for 10 seconds that unarchives that archive", async () => {
    resolve(adminSetCampaignArchivedAction, { data: { id: "cmp_1" } });
    archivedToast("cmp_1", AT);

    await clickUndo();

    expect(adminSetCampaignArchivedAction).toHaveBeenCalledWith({
      campaignId: "cmp_1",
      archived: false,
      archivedAt: AT,
    });
    expect(toast.success).toHaveBeenLastCalledWith("Campaign unarchived");
  });
});

describe("the Undo button", () => {
  it("reports a network error instead of rejecting", async () => {
    vi.mocked(adminSetCampaignArchivedAction).mockRejectedValue(
      new Error("offline"),
    );
    archivedToast("cmp_1", AT);

    await clickUndo();

    expect(toast.error).toHaveBeenCalledWith("Undo failed. Refresh and check.");
  });

  it("runs once on a double click", async () => {
    resolve(adminSetCampaignArchivedAction, { data: { id: "cmp_1" } });
    archivedToast("cmp_1", AT);

    await Promise.all([clickUndo(), clickUndo()]);

    expect(adminSetCampaignArchivedAction).toHaveBeenCalledTimes(1);
  });
});
