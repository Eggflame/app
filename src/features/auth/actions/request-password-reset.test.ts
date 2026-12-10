import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { requestPasswordReset: vi.fn() }, options: {} },
}));

vi.mock("@/lib/logger");

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("better-auth/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("better-auth/api")>();
  return { ...actual, getIP: vi.fn(actual.getIP) };
});

import { getIP } from "better-auth/api";
import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

describe("requestPasswordResetAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60 * 60_000);
    resolve(auth.api.requestPasswordReset, {});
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

  it("warns and still limits per email when no client address resolves", async () => {
    vi.mocked(getIP).mockReturnValue(null);
    const email = "no-address@example.com";

    const results = [];
    for (let i = 0; i < 4; i += 1) {
      results.push(await requestPasswordResetAction({ email }));
    }

    expect(results.slice(0, 3)).toEqual(Array(3).fill({ data: undefined }));
    expect(results[3]?.serverError).toBe(
      "Too many requests. Please try again in a moment.",
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "Password reset request has no client address",
    );
  });
});
