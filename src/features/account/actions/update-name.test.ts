import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { updateUser: vi.fn() } },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { updateAccountNameAction } from "@/features/account/actions/update-name";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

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

describe("updateAccountNameAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(auth.api.updateUser, {});
  });

  it("updates the name for a brand member", async () => {
    signInAsBrandMember();

    const result = await updateAccountNameAction({ name: "  Maya Hoffmann " });

    expect(auth.api.updateUser).toHaveBeenCalledWith({
      body: { name: "Maya Hoffmann" },
      headers: expect.any(Headers),
    });
    expect(result).toEqual({ data: { name: "Maya Hoffmann" } });
  });

  it("updates the name for a creator member", async () => {
    signInAsCreatorMember();

    const result = await updateAccountNameAction({ name: "Sam Rivera" });

    expect(auth.api.updateUser).toHaveBeenCalledWith({
      body: { name: "Sam Rivera" },
      headers: expect.any(Headers),
    });
    expect(result).toEqual({ data: { name: "Sam Rivera" } });
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("refuses admins", async () => {
    setActor({ role: "admin" });

    const result = await updateAccountNameAction({ name: "Admin" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("refuses non-members", async () => {
    setActor({
      role: "user",
      user: { id: "usr_stranger", email: "stranger@example.com", name: "Pat" },
      session: { activeOrganizationId: "org_other" },
      platform: null,
    });

    const result = await updateAccountNameAction({ name: "Pat" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("rejects a blank name", async () => {
    signInAsBrandMember();

    const result = await updateAccountNameAction({ name: "   " });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.updateUser).not.toHaveBeenCalled();
  });

  it("surfaces a Better Auth APIError message", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.updateUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Update blocked" }),
    );

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Update blocked" });
    expect(logger.error).toHaveBeenCalled();
  });

  it("masks an unknown error", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.updateUser).mockRejectedValue(new Error("db down"));

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Could not save your name" });
    expect(logger.error).toHaveBeenCalled();
  });
});
