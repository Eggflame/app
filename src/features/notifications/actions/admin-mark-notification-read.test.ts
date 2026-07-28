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

import { adminMarkNotificationReadAction } from "@/features/notifications/actions/admin-mark-notification-read";
import { db } from "@/lib/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.notification.updateMany).mockResolvedValue({
    count: 1,
  } as never);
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
    vi.mocked(db.notification.updateMany).mockResolvedValue({
      count: 0,
    } as never);

    const result = await adminMarkNotificationReadAction({ id: "ntf_other" });

    expect(result?.data).toEqual({ ok: true });
  });
});
