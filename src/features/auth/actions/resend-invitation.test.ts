import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { signInMagicLink: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");

import { resendInvitationAction } from "@/features/auth/actions/resend-invitation";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

describe("resendInvitationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.signInMagicLink, {});
  });

  it("resends the magic link with the set-password callback", async () => {
    const result = await resendInvitationAction({ email: "new@brand.test" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: {
        email: "new@brand.test",
        callbackURL: "/set-password",
        errorCallbackURL: "/invitation-expired?email=new%40brand.test",
      },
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
