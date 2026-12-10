import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { requestPasswordReset: vi.fn() }, options: {} },
}));

vi.mock("@/lib/logger");

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: vi.fn(async () => ({ allowed: true, retryAfterMs: 0 })),
}));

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
import { rateLimit } from "@/lib/rate-limit";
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

  it.each([
    ["an Error", new Error("SMTP relay down")],
    ["a non-Error value", "boom"],
  ])(
    "answers fixed copy and logs the failure when the library throws %s",
    async (_, thrown) => {
      vi.mocked(auth.api.requestPasswordReset).mockRejectedValue(thrown);

      const result = await requestPasswordResetAction({
        email: "admin@eggflame.com",
      });

      expect(result?.serverError).toBe(
        "Failed to send reset link. Please try again in a moment.",
      );
      expect(logger.error).toHaveBeenCalledWith(
        { err: thrown },
        "Password reset request failed",
      );
    },
  );

  it("warns and still limits per email when no client address resolves", async () => {
    vi.mocked(getIP).mockReturnValue(null);

    await requestPasswordResetAction({ email: "No-Address@example.com" });

    expect(vi.mocked(rateLimit).mock.calls.map(([key]) => key)).toEqual([
      "password-reset:no-address@example.com",
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      "Password reset request has no client address",
    );
  });
});
