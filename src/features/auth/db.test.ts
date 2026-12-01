import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import { updateUser } from "./db";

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
