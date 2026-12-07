import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { requestPasswordReset: vi.fn() } },
}));

import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { auth } from "@/lib/auth";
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

  it("stops a fourth reset request for the same email within five minutes", async () => {
    const email = `limited-${Date.now()}@eggflame.com`;

    for (let i = 0; i < 3; i += 1) {
      await requestPasswordResetAction({ email });
    }
    const result = await requestPasswordResetAction({ email });

    expect(result).toEqual({
      serverError: "Too many requests. Please try again in a moment.",
    });
    expect(auth.api.requestPasswordReset).toHaveBeenCalledTimes(3);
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
