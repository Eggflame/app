import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    user: { update: vi.fn() },
    account: { findFirst: vi.fn() },
  },
}));

import { db } from "@/lib/prisma";
import { hasPassword, updateUser } from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("updateUser", () => {
  it("updates the user by id and returns the row", async () => {
    vi.mocked(db.user.update).mockResolvedValue({
      id: "usr_1",
      name: "Ada",
    } as never);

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
    vi.mocked(db.account.findFirst).mockResolvedValue({
      id: "acc_1",
    } as never);

    await hasPassword("usr_1");

    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: "usr_1", providerId: "credential" },
      select: { id: true },
    });
  });

  it("returns true when a credential account exists", async () => {
    vi.mocked(db.account.findFirst).mockResolvedValue({
      id: "acc_1",
    } as never);
    expect(await hasPassword("usr_1")).toBe(true);
  });

  it("returns false when no credential account exists", async () => {
    vi.mocked(db.account.findFirst).mockResolvedValue(null as never);
    expect(await hasPassword("usr_1")).toBe(false);
  });
});
