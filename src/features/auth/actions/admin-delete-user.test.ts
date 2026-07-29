import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { removeUser: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminDeleteUserAction } from "@/features/auth/actions/admin-delete-user";
import { auth } from "@/lib/auth";
import { resolve } from "@/test/helpers";

describe("adminDeleteUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.removeUser, {});
  });

  it("removes the user with the request headers", async () => {
    const result = await adminDeleteUserAction({ userId: "usr_1" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeUser).toHaveBeenCalledWith({
      body: { userId: "usr_1" },
      headers: expect.any(Headers),
    });
  });

  it("rejects a missing user id at the schema boundary", async () => {
    const result = await adminDeleteUserAction({} as never);

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.removeUser).not.toHaveBeenCalled();
  });

  it("accepts an empty user id and forwards it to Better Auth", async () => {
    const result = await adminDeleteUserAction({ userId: "" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeUser).toHaveBeenCalledWith({
      body: { userId: "" },
      headers: expect.any(Headers),
    });
  });

  it("lets a Better Auth APIError escape unmapped", async () => {
    vi.mocked(auth.api.removeUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User not found" }),
    );

    await expect(
      adminDeleteUserAction({ userId: "usr_x" }),
    ).rejects.toBeInstanceOf(APIError);
  });
});
