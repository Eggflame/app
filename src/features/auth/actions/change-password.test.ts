import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { changePassword: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");

import { changePasswordAction } from "@/features/auth/actions/change-password";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  currentPassword: "old-secret",
  newPassword: "NewSecret1!",
  confirmPassword: "NewSecret1!",
};

describe("changePasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.changePassword, {});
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
