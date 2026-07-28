import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: { notification: { updateMany: vi.fn() } },
}));

import { adminBulkMarkNotificationsReadAction } from "@/features/notifications/actions/admin-bulk-mark-notifications-read";
import { db } from "@/lib/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.notification.updateMany).mockResolvedValue({
    count: 2,
  } as never);
});

describe("adminBulkMarkNotificationsReadAction", () => {
  it("rejects an empty id list at the schema boundary", async () => {
    const result = await adminBulkMarkNotificationsReadAction({ ids: [] });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a list containing an empty id", async () => {
    const result = await adminBulkMarkNotificationsReadAction({
      ids: ["ntf_1", ""],
    });

    expect(result?.validationErrors).toBeDefined();
  });

  it("rejects more than 500 ids", async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `ntf_${i}`);

    const result = await adminBulkMarkNotificationsReadAction({ ids });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("accepts exactly 500 ids", async () => {
    const ids = Array.from({ length: 500 }, (_, i) => `ntf_${i}`);

    const result = await adminBulkMarkNotificationsReadAction({ ids });

    expect(result?.data).toEqual({ ok: true, count: 500 });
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

  it("reports the input length as count even when fewer rows matched", async () => {
    vi.mocked(db.notification.updateMany).mockResolvedValue({
      count: 0,
    } as never);

    const result = await adminBulkMarkNotificationsReadAction({
      ids: ["ntf_1", "ntf_2", "ntf_3"],
    });

    expect(result?.data).toEqual({ ok: true, count: 3 });
  });
});
