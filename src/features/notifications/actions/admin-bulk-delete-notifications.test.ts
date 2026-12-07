import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminBulkDeleteNotificationsAction } from "@/features/notifications/actions/admin-bulk-delete-notifications";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.notification.deleteMany, {
    count: 2,
  });
});

describe("adminBulkDeleteNotificationsAction", () => {
  it("rejects an empty id list at the schema boundary", async () => {
    const result = await adminBulkDeleteNotificationsAction({ ids: [] });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes the caller's selected notifications regardless of read state", async () => {
    const result = await adminBulkDeleteNotificationsAction({
      ids: ["ntf_1", "ntf_2"],
    });

    expect(result?.data).toEqual({ ok: true, count: 2 });
    expect(db.notification.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["ntf_1", "ntf_2"] }, userId: "usr_admin" },
    });
  });
});
