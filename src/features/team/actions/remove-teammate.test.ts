import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/organization", () => ({
  getBrandForMember: vi.fn(async () => ({
    organization: { id: "org_brand", name: "Acme" },
  })),
  getCreatorForMember: vi.fn(async () => null),
}));
vi.mock("@/features/team/db", () => ({
  getOrganizationMember: vi.fn(async () => ({
    id: "mem_2",
    organizationId: "org_brand",
    userId: "usr_2",
    user: {
      email: "teammate@acme.test",
      role: "user",
      members: [{ organizationId: "org_brand" }],
    },
  })),
  deleteTeamMemberAndUser: vi.fn(async () => {
    throw new Error("db down");
  }),
}));

import { removeTeammateAction } from "@/features/team/actions/remove-teammate";
import { setActor } from "@/test/actor";

describe("removeTeammateAction when the database fails", () => {
  it("masks the error", async () => {
    setActor({ role: "user", platform: null });

    const result = await removeTeammateAction({ memberId: "mem_2" });

    expect(result).toEqual({ serverError: "Failed to remove member" });
  });
});
