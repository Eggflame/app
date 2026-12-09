import { BRAND_USER_PASSWORD, seedBrandUser } from "../helpers/brand-app";
import { prisma } from "../helpers/db";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../setup/sandbox";
import { signInAs } from "./session";

/** Seeds a user with a password in the organization and signs them in as the actor. */
export async function signInAsMember(organizationId: string, role = "owner") {
  const user = await seedBrandUser(organizationId);
  if (role !== "owner") {
    await prisma.member.updateMany({
      where: { userId: user.userId },
      data: { role },
    });
  }
  signInAs({ email: user.email, password: BRAND_USER_PASSWORD });
  return user;
}

/** Signs the seeded admin back in after `signInAsMember`. */
export function signInAsAdmin(): void {
  signInAs({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
}
