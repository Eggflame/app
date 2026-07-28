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

vi.mock("@/lib/auth", () => ({
  auth: { api: { removeUser: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminDeleteUserAction } from "@/features/auth/actions/admin-delete-user";
import { auth } from "@/lib/auth";

describe("adminDeleteUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.removeUser).mockResolvedValue({} as never);
  });

  it("removes the user with the request headers", async () => {
    const result = await adminDeleteUserAction({ userId: "usr_1" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeUser).toHaveBeenCalledWith({
      body: { userId: "usr_1" },
      headers: expect.any(Headers),
    });
  });

  it("rejects a missing user id at the schema boundary", async () => {
    const result = await adminDeleteUserAction({} as never);

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.removeUser).not.toHaveBeenCalled();
  });

  it("accepts an empty user id and forwards it to Better Auth", async () => {
    const result = await adminDeleteUserAction({ userId: "" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeUser).toHaveBeenCalledWith({
      body: { userId: "" },
      headers: expect.any(Headers),
    });
  });

  it("lets a Better Auth APIError escape unmapped", async () => {
    vi.mocked(auth.api.removeUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User not found" }),
    );

    await expect(
      adminDeleteUserAction({ userId: "usr_x" }),
    ).rejects.toBeInstanceOf(APIError);
  });
});
