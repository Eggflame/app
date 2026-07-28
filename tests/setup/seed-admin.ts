/**
 * Seeds the sandbox admin, mirroring `src/scripts/create-admin-user.ts` but
 * failing loudly (that script swallows errors into a log line, which would let
 * the suite boot against an empty database).
 *
 * Runs as a child process of `tests/setup/server.ts` with the sandbox env, so
 * importing app modules here is safe: their env-parsing side effects see the
 * sandbox values, not the developer's shell.
 */

import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "./sandbox";

const main = async () => {
  const { user } = await auth.api.createUser({
    body: {
      name: "Admin User",
      password: ADMIN_PASSWORD,
      email: ADMIN_EMAIL,
      role: "admin",
    },
  });

  const organization = await auth.api.createOrganization({
    body: {
      name: "Eggflame",
      slug: "eggflame",
      userId: user.id,
    },
  });

  if (!organization) {
    throw new Error("Failed to create platform organization");
  }

  await db.platform.create({
    data: {
      organizationId: organization.id,
      legalName: "Eggflame",
    },
  });

  // Sign-in enforces `requireEmailVerification`, and there is no verification
  // flow in the sandbox, so the seeded admin is verified directly in the DB.
  await db.user.updateMany({
    where: { email: ADMIN_EMAIL },
    data: { emailVerified: true },
  });

  console.log(`[e2e] seeded admin ${ADMIN_EMAIL}`);
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[e2e] admin seeding failed", error);
    process.exit(1);
  });
