import {
  adminAc,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";
import { describe, expect, it } from "vitest";
import { organizationRoles } from "@/lib/organization-roles";

describe("organizationRoles", () => {
  it.each(Object.keys(organizationRoles) as (keyof typeof organizationRoles)[])(
    "lets the %s role create, list and revoke API keys",
    (role) => {
      const result = organizationRoles[role].authorize({
        apiKey: ["create", "read", "delete"],
      });

      expect(result.success).toBe(true);
    },
  );

  it("keeps the default organization permissions of each role", () => {
    expect(organizationRoles.owner.statements).toMatchObject(
      ownerAc.statements,
    );
    expect(organizationRoles.admin.statements).toMatchObject(
      adminAc.statements,
    );
    expect(organizationRoles.member.statements).toMatchObject(
      memberAc.statements,
    );
  });
});
