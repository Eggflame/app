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

  // `contactEmail` is required by the self-billing flow; seeding it here keeps
  // the single Platform row complete, so no spec has to patch it (and a retry
  // can never race a second platform organization into existence).
  await db.platform.create({
    data: {
      organizationId: organization.id,
      legalName: "Eggflame",
      contactEmail: "billing@eggflame.test",
    },
  });

  // A fresh FX row keeps the sandbox hermetic: without one, the first campaign
  // page render fetches live rates from frankfurter.dev, which can hang on CI.
  // USD only, so specs can also cover the no-rate-available path (GBP).
  await db.fxRate.create({
    data: { base: "EUR", rates: { USD: 1.1 }, fetchedAt: new Date() },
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
