import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: {
      id: "usr_admin",
      email: "admin@eggflame.com",
      name: "Admin User",
      role: "admin",
    },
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
  auth: { api: { updateUser: vi.fn(), changeEmail: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { updateAccountAction } from "@/features/auth/actions/update-account";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

describe("updateAccountAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.updateUser).mockResolvedValue({} as never);
    vi.mocked(auth.api.changeEmail).mockResolvedValue({} as never);
  });

  it("touches nothing when name and email are unchanged", async () => {
    const result = await updateAccountAction({
      name: "Admin User",
      email: "admin@eggflame.com",
    });

    expect(result).toEqual({ data: undefined });
    expect(auth.api.updateUser).not.toHaveBeenCalled();
    expect(auth.api.changeEmail).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith("Account updated successfully");
  });

  it("updates only the name when the email is unchanged", async () => {
    const result = await updateAccountAction({
      name: "Renamed Admin",
      email: "admin@eggflame.com",
    });

    expect(result).toEqual({ data: undefined });
    expect(auth.api.updateUser).toHaveBeenCalledWith({
      body: { name: "Renamed Admin" },
      headers: expect.any(Headers),
    });
    expect(auth.api.changeEmail).not.toHaveBeenCalled();
  });

  it("changes only the email when the name is unchanged", async () => {
    const result = await updateAccountAction({
      name: "Admin User",
      email: "new@eggflame.com",
    });

    expect(result).toEqual({ data: undefined });
    expect(auth.api.changeEmail).toHaveBeenCalledWith({
      body: { newEmail: "new@eggflame.com" },
      headers: expect.any(Headers),
    });
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("updates the name before the email when both change", async () => {
    await updateAccountAction({
      name: "Renamed Admin",
      email: "new@eggflame.com",
    });

    const nameOrder = vi.mocked(auth.api.updateUser).mock
      .invocationCallOrder[0];
    const emailOrder = vi.mocked(auth.api.changeEmail).mock
      .invocationCallOrder[0];
    expect(nameOrder).toBeLessThan(emailOrder);
  });

  it("surfaces a raw Better Auth APIError message and skips the email change", async () => {
    vi.mocked(auth.api.updateUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Name update not allowed" }),
    );

    const result = await updateAccountAction({
      name: "Renamed Admin",
      email: "new@eggflame.com",
    });

    expect(result?.serverError).toBe("Name update not allowed");
    expect(auth.api.changeEmail).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown email-change error behind a generic message", async () => {
    vi.mocked(auth.api.changeEmail).mockRejectedValue(new Error("db down"));

    const result = await updateAccountAction({
      name: "Admin User",
      email: "new@eggflame.com",
    });

    expect(result?.serverError).toBe("Failed to update account");
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects an empty name at the schema boundary", async () => {
    const result = await updateAccountAction({
      name: "",
      email: "admin@eggflame.com",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await updateAccountAction({
      name: "Admin User",
      email: "not-an-email",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changeEmail).not.toHaveBeenCalled();
  });
});
