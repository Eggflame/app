import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

vi.mock("@/lib/auth", () => ({
  auth: { api: { setRole: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminUpdateUserAction } from "@/features/auth/actions/admin-update-user";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  userId: "usr_1",
  name: "Renamed User",
  role: "admin" as const,
};

describe("adminUpdateUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.user.update, {});
    resolve(auth.api.setRole, {});
  });

  it("updates the name in the database, then sets the role via Better Auth", async () => {
    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Renamed User" },
    });
    expect(auth.api.setRole).toHaveBeenCalledWith({
      body: { userId: "usr_1", role: "admin" },
      headers: expect.any(Headers),
    });
    const updateOrder = vi.mocked(db.user.update).mock.invocationCallOrder[0];
    const roleOrder = vi.mocked(auth.api.setRole).mock.invocationCallOrder[0];
    expect(updateOrder).toBeLessThan(roleOrder);
  });

  it("rejects an empty name at the schema boundary", async () => {
    const result = await adminUpdateUserAction({ ...VALID_INPUT, name: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("rejects a role outside user/admin", async () => {
    const result = await adminUpdateUserAction({
      ...VALID_INPUT,
      role: "owner" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("skips the role update when the database write fails", async () => {
    vi.mocked(db.user.update).mockRejectedValue(new Error("write conflict"));

    await expect(adminUpdateUserAction(VALID_INPUT)).rejects.toThrow(
      "write conflict",
    );
    expect(auth.api.setRole).not.toHaveBeenCalled();
  });

  it("leaves the name updated when the role update fails afterwards", async () => {
    vi.mocked(auth.api.setRole).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid role" }),
    );

    await expect(adminUpdateUserAction(VALID_INPUT)).rejects.toBeInstanceOf(
      APIError,
    );
    expect(db.user.update).toHaveBeenCalled();
  });
});
