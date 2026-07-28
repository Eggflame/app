import { APIError } from "better-auth/api";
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
  db: { user: { update: vi.fn() } },
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { setRole: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminUpdateUserAction } from "@/features/auth/actions/admin-update-user";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";

const VALID_INPUT = {
  userId: "usr_1",
  name: "Renamed User",
  role: "admin" as const,
};

describe("adminUpdateUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.user.update).mockResolvedValue({} as never);
    vi.mocked(auth.api.setRole).mockResolvedValue({} as never);
  });

  it("updates the name in the database, then sets the role via Better Auth", async () => {
    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Renamed User" },
    });
    expect(auth.api.setRole).toHaveBeenCalledWith({
      body: { userId: "usr_1", role: "admin" },
      headers: expect.any(Headers),
    });
    const updateOrder = vi.mocked(db.user.update).mock.invocationCallOrder[0];
    const roleOrder = vi.mocked(auth.api.setRole).mock.invocationCallOrder[0];
    expect(updateOrder).toBeLessThan(roleOrder);
  });

  it("rejects an empty name at the schema boundary", async () => {
    const result = await adminUpdateUserAction({ ...VALID_INPUT, name: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("rejects a role outside user/admin", async () => {
    const result = await adminUpdateUserAction({
      ...VALID_INPUT,
      role: "owner" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("skips the role update when the database write fails", async () => {
    vi.mocked(db.user.update).mockRejectedValue(new Error("write conflict"));

    await expect(adminUpdateUserAction(VALID_INPUT)).rejects.toThrow(
      "write conflict",
    );
    expect(auth.api.setRole).not.toHaveBeenCalled();
  });

  it("leaves the name updated when the role update fails afterwards", async () => {
    vi.mocked(auth.api.setRole).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid role" }),
    );

    await expect(adminUpdateUserAction(VALID_INPUT)).rejects.toBeInstanceOf(
      APIError,
    );
    expect(db.user.update).toHaveBeenCalled();
  });
});
