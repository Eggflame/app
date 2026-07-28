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
  db: { notification: { deleteMany: vi.fn() } },
}));

import { adminBulkDeleteNotificationsAction } from "@/features/notifications/actions/admin-bulk-delete-notifications";
import { db } from "@/lib/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.notification.deleteMany).mockResolvedValue({
    count: 2,
  } as never);
});

describe("adminBulkDeleteNotificationsAction", () => {
  it("rejects an empty id list at the schema boundary", async () => {
    const result = await adminBulkDeleteNotificationsAction({ ids: [] });

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.deleteMany).not.toHaveBeenCalled();
  });

  it("rejects a list containing an empty id", async () => {
    const result = await adminBulkDeleteNotificationsAction({
      ids: ["ntf_1", ""],
    });

    expect(result?.validationErrors).toBeDefined();
  });

  it("rejects more than 500 ids", async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `ntf_${i}`);

    const result = await adminBulkDeleteNotificationsAction({ ids });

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

  it("reports the input length as count even when fewer rows matched", async () => {
    vi.mocked(db.notification.deleteMany).mockResolvedValue({
      count: 0,
    } as never);

    const result = await adminBulkDeleteNotificationsAction({
      ids: ["ntf_1", "ntf_2", "ntf_3"],
    });

    expect(result?.data).toEqual({ ok: true, count: 3 });
  });
});
