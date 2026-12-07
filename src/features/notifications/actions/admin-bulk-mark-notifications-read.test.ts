import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminBulkMarkNotificationsReadAction } from "@/features/notifications/actions/admin-bulk-mark-notifications-read";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.notification.updateMany, {
    count: 2,
  });
});

describe("adminBulkMarkNotificationsReadAction", () => {
  it("rejects an empty id list at the schema boundary", async () => {
    const result = await adminBulkMarkNotificationsReadAction({ ids: [] });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("marks only the caller's unread copies of the selected ids", async () => {
    const result = await adminBulkMarkNotificationsReadAction({
      ids: ["ntf_1", "ntf_2"],
    });

    expect(result?.data).toEqual({ ok: true, count: 2 });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["ntf_1", "ntf_2"] },
        userId: "usr_admin",
        readAt: { isSet: false },
      },
      data: { readAt: expect.any(Date) },
    });
  });
});
