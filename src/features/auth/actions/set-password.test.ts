import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { setPassword: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");

import { setPasswordAction } from "@/features/auth/actions/set-password";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  password: "NewSecret1!",
  confirmPassword: "NewSecret1!",
};

describe("setPasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.setPassword, {});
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
