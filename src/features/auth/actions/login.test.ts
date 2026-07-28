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
  auth: { api: { getSession: vi.fn(), signInEmail: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { loginAction } from "@/features/auth/actions/login";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

const VALID_INPUT = {
  email: "admin@eggflame.com",
  password: "Str0ng!Pass",
  rememberMe: true,
};

describe("loginAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.getSession).mockResolvedValue(null as never);
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);
  });

  it("rejects a legacy weak password at the schema boundary before consulting Better Auth", async () => {
    const result = await loginAction({
      email: "admin@eggflame.com",
      password: "legacy-password",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.getSession).not.toHaveBeenCalled();
    expect(auth.api.signInEmail).not.toHaveBeenCalled();
  });

  it("refuses to sign in when a session already exists", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "usr_1" },
      session: { id: "ses_1" },
    } as never);

    const result = await loginAction(VALID_INPUT);

    expect(result?.serverError).toBe("You are already logged in");
    expect(auth.api.signInEmail).not.toHaveBeenCalled();
  });

  it("signs in without forwarding the request headers to signInEmail", async () => {
    const result = await loginAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.getSession).toHaveBeenCalledWith({
      headers: expect.any(Headers),
    });
    expect(auth.api.signInEmail).toHaveBeenCalledWith({
      body: {
        email: "admin@eggflame.com",
        password: "Str0ng!Pass",
        rememberMe: true,
      },
    });
    expect(logger.info).toHaveBeenCalledWith("User logged in successfully");
  });

  it("defaults rememberMe to false when omitted", async () => {
    await loginAction({
      email: "admin@eggflame.com",
      password: "Str0ng!Pass",
    });

    expect(auth.api.signInEmail).toHaveBeenCalledWith({
      body: {
        email: "admin@eggflame.com",
        password: "Str0ng!Pass",
        rememberMe: false,
      },
    });
  });

  it("maps a 4xx APIError to an invalid-credentials message without logging", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("UNAUTHORIZED", { message: "Invalid credentials" }),
    );

    const result = await loginAction(VALID_INPUT);

    expect(result?.serverError).toBe("Invalid email or password");
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("maps a 5xx APIError to a service-level message and logs it", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("INTERNAL_SERVER_ERROR", { message: "boom" }),
    );

    const result = await loginAction(VALID_INPUT);

    expect(result?.serverError).toBe(
      "Login is temporarily unavailable. Please try again in a moment.",
    );
    expect(logger.error).toHaveBeenCalled();
  });

  it("maps a non-API error to the service-level message", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new Error("network reset"),
    );

    const result = await loginAction(VALID_INPUT);

    expect(result?.serverError).toBe(
      "Login is temporarily unavailable. Please try again in a moment.",
    );
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await loginAction({
      email: "not-an-email",
      password: "Str0ng!Pass",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.getSession).not.toHaveBeenCalled();
  });
});
