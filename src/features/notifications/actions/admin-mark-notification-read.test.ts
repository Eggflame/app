import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminMarkNotificationReadAction } from "@/features/notifications/actions/admin-mark-notification-read";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.notification.updateMany, {
    count: 1,
  });
});

describe("adminMarkNotificationReadAction", () => {
  it("rejects an empty notification id at the schema boundary", async () => {
    const result = await adminMarkNotificationReadAction({ id: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("marks only the caller's unread copy of the notification", async () => {
    const result = await adminMarkNotificationReadAction({ id: "ntf_1" });

    expect(result?.data).toEqual({ ok: true });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "ntf_1", userId: "usr_admin", readAt: { isSet: false } },
      data: { readAt: expect.any(Date) },
    });
  });

  it("still reports ok when no row matched", async () => {
    resolve(db.notification.updateMany, {
      count: 0,
    });

    const result = await adminMarkNotificationReadAction({ id: "ntf_other" });

    expect(result?.data).toEqual({ ok: true });
  });
});
