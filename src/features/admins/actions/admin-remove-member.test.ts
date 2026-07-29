import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { removeMember: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");

import { adminRemoveMemberAction } from "@/features/admins/actions/admin-remove-member";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

describe("adminRemoveMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.removeMember, {});
  });

  it("removes the member, passing the member id as memberIdOrEmail", async () => {
    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeMember).toHaveBeenCalledWith({
      body: { organizationId: "org_1", memberIdOrEmail: "mbr_1" },
      headers: expect.any(Headers),
    });
  });

  it("surfaces a raw Better Auth APIError message to the caller", async () => {
    vi.mocked(auth.api.removeMember).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Cannot remove the only owner" }),
    );

    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result?.serverError).toBe("Cannot remove the only owner");
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown error behind a generic message", async () => {
    vi.mocked(auth.api.removeMember).mockRejectedValue(new Error("db down"));

    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result?.serverError).toBe("Failed to remove member");
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects a missing member id at the schema boundary", async () => {
    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
    } as never);

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.removeMember).not.toHaveBeenCalled();
  });
});
