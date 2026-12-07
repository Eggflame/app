import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { changePassword: vi.fn() } },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { changeAccountPasswordAction } from "@/features/account/actions/change-password";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  currentPassword: "old-secret",
  newPassword: "NewSecret1!",
  confirmPassword: "NewSecret1!",
};

function signInAsBrandMember() {
  setActor({
    role: "user",
    user: { id: "usr_maya", email: "maya@acme.test", name: "Maya" },
    session: { activeOrganizationId: "org_brand" },
    platform: null,
  });
  resolve(db.brand.findFirst, {
    id: "brd_1",
    organizationId: "org_brand",
    organization: { id: "org_brand", name: "Acme" },
  });
  resolve(db.creator.findFirst, null);
}

function signInAsCreatorMember() {
  setActor({
    role: "user",
    user: { id: "usr_sam", email: "sam@example.com", name: "Sam" },
    session: { activeOrganizationId: "org_creator" },
    platform: null,
  });
  resolve(db.brand.findFirst, null);
  resolve(db.creator.findFirst, {
    id: "crt_1",
    organizationId: "org_creator",
    organization: { id: "org_creator", name: "Sam Studio" },
  });
}

describe("changeAccountPasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(auth.api.changePassword, {});
  });

  it("changes the password for a brand member", async () => {
    signInAsBrandMember();

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.changePassword).toHaveBeenCalledWith({
      body: {
        currentPassword: "old-secret",
        newPassword: "NewSecret1!",
        revokeOtherSessions: false,
      },
      headers: expect.any(Headers),
    });
  });

  it("changes the password for a creator member", async () => {
    signInAsCreatorMember();

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.changePassword).toHaveBeenCalledWith({
      body: {
        currentPassword: "old-secret",
        newPassword: "NewSecret1!",
        revokeOtherSessions: false,
      },
      headers: expect.any(Headers),
    });
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("changes the password for an admin", async () => {
    setActor({ role: "admin" });

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ data: undefined });
    expect(auth.api.changePassword).toHaveBeenCalledOnce();
  });

  it("rejects mismatched confirmation", async () => {
    signInAsBrandMember();

    const result = await changeAccountPasswordAction({
      ...VALID_INPUT,
      confirmPassword: "Different1!",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.changePassword).not.toHaveBeenCalled();
  });

  it("shows a wrong current password on its field", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.changePassword).mockRejectedValue(
      APIError.from("BAD_REQUEST", {
        code: "INVALID_PASSWORD",
        message: "Invalid password",
      }),
    );

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({
      validationErrors: {
        currentPassword: { _errors: ["Current password is incorrect."] },
      },
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("surfaces a Better Auth APIError message", async () => {
    signInAsCreatorMember();
    vi.mocked(auth.api.changePassword).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid password" }),
    );

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Invalid password" });
    expect(logger.error).toHaveBeenCalled();
  });

  it("masks an unknown error", async () => {
    signInAsCreatorMember();
    vi.mocked(auth.api.changePassword).mockRejectedValue(new Error("db down"));

    const result = await changeAccountPasswordAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Failed to change password" });
    expect(logger.error).toHaveBeenCalled();
  });
});
