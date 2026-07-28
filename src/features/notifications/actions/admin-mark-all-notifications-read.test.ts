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

import { adminMarkAllNotificationsReadAction } from "@/features/notifications/actions/admin-mark-all-notifications-read";
import { db } from "@/lib/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.notification.updateMany).mockResolvedValue({
    count: 3,
  } as never);
});

describe("adminMarkAllNotificationsReadAction", () => {
  it("rejects a missing input object at the schema boundary", async () => {
    const result = await adminMarkAllNotificationsReadAction(
      undefined as never,
    );

    expect(result?.validationErrors).toBeDefined();
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("marks every unread notification of the caller", async () => {
    const result = await adminMarkAllNotificationsReadAction({});

    expect(result?.data).toEqual({ ok: true });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: "usr_admin", readAt: { isSet: false } },
      data: { readAt: expect.any(Date) },
    });
  });

  it("ignores unknown keys in the input", async () => {
    const result = await adminMarkAllNotificationsReadAction({
      junk: 1,
    } as never);

    expect(result?.data).toEqual({ ok: true });
    expect(db.notification.updateMany).toHaveBeenCalledTimes(1);
  });
});
