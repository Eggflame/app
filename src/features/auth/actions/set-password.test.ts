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
  auth: { api: { setPassword: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { setPasswordAction } from "@/features/auth/actions/set-password";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

const VALID_INPUT = {
  password: "NewSecret1!",
  confirmPassword: "NewSecret1!",
};

describe("setPasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.setPassword).mockResolvedValue({} as never);
  });

  it("sets the password for the current session", async () => {
    const result = await setPasswordAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.setPassword).toHaveBeenCalledWith({
      body: { newPassword: "NewSecret1!" },
      headers: expect.any(Headers),
    });
    expect(logger.info).toHaveBeenCalledWith("Password set successfully");
  });

  it("rejects a password without a special character", async () => {
    const result = await setPasswordAction({
      password: "NewSecret1",
      confirmPassword: "NewSecret1",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.setPassword).not.toHaveBeenCalled();
  });

  it("rejects mismatched confirmation", async () => {
    const result = await setPasswordAction({
      ...VALID_INPUT,
      confirmPassword: "Different1!",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.setPassword).not.toHaveBeenCalled();
  });

  it("surfaces a raw Better Auth APIError message to the caller", async () => {
    vi.mocked(auth.api.setPassword).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Password already set" }),
    );

    const result = await setPasswordAction(VALID_INPUT);

    expect(result?.serverError).toBe("Password already set");
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown error behind a generic message", async () => {
    vi.mocked(auth.api.setPassword).mockRejectedValue(new Error("db down"));

    const result = await setPasswordAction(VALID_INPUT);

    expect(result?.serverError).toBe(
      "Something went wrong while setting password",
    );
    expect(logger.error).toHaveBeenCalled();
  });
});
