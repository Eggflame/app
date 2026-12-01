import { createAccessControl } from "better-auth/plugins/access";
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";

export const organizationAccessControl = createAccessControl({
  ...defaultStatements,
  apiKey: ["create", "read", "update", "delete"],
});

const manageApiKeys = { apiKey: ["create", "read", "delete"] } as const;

export const organizationRoles = {
  owner: organizationAccessControl.newRole({
    ...ownerAc.statements,
    ...manageApiKeys,
  }),
  admin: organizationAccessControl.newRole({
    ...adminAc.statements,
    ...manageApiKeys,
  }),
  member: organizationAccessControl.newRole({
    ...memberAc.statements,
    ...manageApiKeys,
  }),
};
