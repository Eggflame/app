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
  auth: { api: { signInMagicLink: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { resendInvitationAction } from "@/features/auth/actions/resend-invitation";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

describe("resendInvitationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.signInMagicLink).mockResolvedValue({} as never);
  });

  it("resends the magic link with the set-password callback", async () => {
    const result = await resendInvitationAction({ email: "new@brand.test" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: { email: "new@brand.test", callbackURL: "/set-password" },
      headers: expect.any(Headers),
    });
    expect(logger.info).toHaveBeenCalledWith(
      "Invitation resent to new@brand.test",
    );
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await resendInvitationAction({ email: "not-an-email" });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("surfaces the raw internal error message to the caller", async () => {
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue(
      new Error("SMTP relay down"),
    );

    const result = await resendInvitationAction({ email: "new@brand.test" });

    expect(result?.serverError).toBe("SMTP relay down");
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("falls back to a generic message for a non-Error rejection", async () => {
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue("boom");

    const result = await resendInvitationAction({ email: "new@brand.test" });

    expect(result?.serverError).toBe(
      "Something went wrong while resending invitation",
    );
  });
});
