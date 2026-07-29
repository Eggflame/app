import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import { hasPassword, updateUser } from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("updateUser", () => {
  it("updates the user by id and returns the row", async () => {
    resolve(db.user.update, {
      id: "usr_1",
      name: "Ada",
    });

    const result = await updateUser("usr_1", { name: "Ada" });

    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Ada" },
    });
    expect(result).toEqual({ id: "usr_1", name: "Ada" });
  });

  it("propagates Prisma errors", async () => {
    vi.mocked(db.user.update).mockRejectedValue(new Error("not found"));
    await expect(updateUser("usr_missing", {})).rejects.toThrow("not found");
  });
});

describe("hasPassword", () => {
  it("looks for a credential account for the user", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });

    await hasPassword("usr_1");

    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: "usr_1", providerId: "credential" },
      select: { id: true },
    });
  });

  it("returns true when a credential account exists", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });
    expect(await hasPassword("usr_1")).toBe(true);
  });

  it("returns false when no credential account exists", async () => {
    resolve(db.account.findFirst, null);
    expect(await hasPassword("usr_1")).toBe(false);
  });
});
