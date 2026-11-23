import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/lib/auth", () => ({
  auth: { api: { signInMagicLink: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

import { requestInvitationLinkAction } from "@/features/auth/actions/request-invitation-link";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { loggedText, resolve } from "@/test/helpers";

describe("requestInvitationLinkAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.user.findUnique, { id: "usr_1", email: "jo@devletters.io" });
    resolve(db.account.findFirst, null);
    resolve(auth.api.signInMagicLink, {});
  });

  it("sends a fresh invitation to an account without a password", async () => {
    const email = `fresh-${Date.now()}@devletters.io`;

    const result = await requestInvitationLinkAction({ email });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: {
        email,
        callbackURL: "/set-password",
        errorCallbackURL: `/invitation-expired?email=${encodeURIComponent(email)}`,
      },
      headers: expect.any(Headers),
    });
    expect(loggedText(logger)).not.toContain(email);
  });

  it("silently skips an account that already has a password", async () => {
    resolve(db.account.findFirst, { id: "acc_1" });

    const result = await requestInvitationLinkAction({
      email: `set-${Date.now()}@devletters.io`,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("silently skips an unknown email", async () => {
    resolve(db.user.findUnique, null);

    const result = await requestInvitationLinkAction({
      email: `unknown-${Date.now()}@devletters.io`,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("rate limits repeated requests for the same email", async () => {
    const email = `limited-${Date.now()}@devletters.io`;

    for (let i = 0; i < 3; i += 1) {
      await requestInvitationLinkAction({ email });
    }
    const result = await requestInvitationLinkAction({ email });

    expect(result).toEqual({
      serverError: "Too many requests. Please try again in a moment.",
    });
    expect(auth.api.signInMagicLink).toHaveBeenCalledTimes(3);
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await requestInvitationLinkAction({ email: "nope" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });
});
