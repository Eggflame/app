import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminUpdateUserAction } from "@/features/auth/actions/admin-update-user";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  userId: "usr_1",
  name: "Renamed User",
};

describe("adminUpdateUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.user.update, {});
  });

  it("updates the name in the database", async () => {
    const result = await adminUpdateUserAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "usr_1" },
      data: { name: "Renamed User" },
    });
  });

  it("rejects an empty name at the schema boundary", async () => {
    const result = await adminUpdateUserAction({ ...VALID_INPUT, name: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("surfaces a failing database write", async () => {
    vi.mocked(db.user.update).mockRejectedValue(new Error("write conflict"));

    await expect(adminUpdateUserAction(VALID_INPUT)).rejects.toThrow(
      "write conflict",
    );
  });
});
