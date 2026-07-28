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
  auth: { api: { requestPasswordReset: vi.fn() } },
}));

import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { auth } from "@/lib/auth";

describe("requestPasswordResetAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.requestPasswordReset).mockResolvedValue({} as never);
  });

  it("requests the reset with the reset-password redirect and no headers", async () => {
    const result = await requestPasswordResetAction({
      email: "admin@eggflame.com",
    });

    expect(result).toEqual({ data: undefined });
    expect(auth.api.requestPasswordReset).toHaveBeenCalledWith({
      body: { email: "admin@eggflame.com", redirectTo: "/reset-password" },
    });
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await requestPasswordResetAction({ email: "not-an-email" });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("surfaces the raw internal error message to the caller", async () => {
    vi.mocked(auth.api.requestPasswordReset).mockRejectedValue(
      new Error("SMTP relay down"),
    );

    const result = await requestPasswordResetAction({
      email: "admin@eggflame.com",
    });

    expect(result?.serverError).toBe("SMTP relay down");
  });

  it("falls back to a generic message for a non-Error rejection", async () => {
    vi.mocked(auth.api.requestPasswordReset).mockRejectedValue("boom");

    const result = await requestPasswordResetAction({
      email: "admin@eggflame.com",
    });

    expect(result?.serverError).toBe("Failed to send reset link");
  });
});
