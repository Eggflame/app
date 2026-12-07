import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminMarkAllNotificationsReadAction } from "@/features/notifications/actions/admin-mark-all-notifications-read";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.notification.updateMany, {
    count: 3,
  });
});

describe("adminMarkAllNotificationsReadAction", () => {
  it("marks every unread notification of the caller", async () => {
    const result = await adminMarkAllNotificationsReadAction({});

    expect(result?.data).toEqual({ ok: true });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: "usr_admin", readAt: { isSet: false } },
      data: { readAt: expect.any(Date) },
    });
  });
});
