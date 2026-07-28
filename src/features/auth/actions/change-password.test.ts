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
  auth: { api: { changePassword: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { changePasswordAction } from "@/features/auth/actions/change-password";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

const VALID_INPUT = {
  currentPassword: "old-secret",
  newPassword: "NewSecret1!",
  confirmPassword: "NewSecret1!",
};

describe("changePasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.changePassword).mockResolvedValue({} as never);
  });

  it("changes the password without revoking other sessions", async () => {
    const result = await changePasswordAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.changePassword).toHaveBeenCalledWith({
      body: {
        currentPassword: "old-secret",
        newPassword: "NewSecret1!",
        revokeOtherSessions: false,
      },
      headers: expect.any(Headers),
    });
    expect(logger.info).toHaveBeenCalledWith("Password changed successfully");
  });

  it("rejects a new password without an uppercase letter", async () => {
    const result = await changePasswordAction({
      currentPassword: "old-secret",
      newPassword: "newsecret1!",
      confirmPassword: "newsecret1!",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("rejects a new password shorter than 8 characters", async () => {
    const result = await changePasswordAction({
      currentPassword: "old-secret",
      newPassword: "Ns1!",
      confirmPassword: "Ns1!",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("rejects mismatched confirmation", async () => {
    const result = await changePasswordAction({
      ...VALID_INPUT,
      confirmPassword: "Different1!",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("rejects an empty current password", async () => {
    const result = await changePasswordAction({
      ...VALID_INPUT,
      currentPassword: "",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("surfaces a raw Better Auth APIError message to the caller", async () => {
    vi.mocked(auth.api.changePassword).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid password" }),
    );

    const result = await changePasswordAction(VALID_INPUT);

    expect(result?.serverError).toBe("Invalid password");
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown error behind a generic message", async () => {
    vi.mocked(auth.api.changePassword).mockRejectedValue(new Error("db down"));

    const result = await changePasswordAction(VALID_INPUT);

    expect(result?.serverError).toBe("Failed to change password");
    expect(logger.error).toHaveBeenCalled();
  });
});
