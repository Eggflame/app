"use server";

import { getOrganizationBySlug } from "@/features/admins/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

const EGGFLAME_SLUG = "eggflame";
const EGGFLAME_NAME = "Eggflame";

async function seedEggflameWorkspace() {
  const existing = await getOrganizationBySlug(EGGFLAME_SLUG);
  if (existing) {
    logger.info(
      { organizationId: existing.id },
      "Eggflame workspace already exists; skipping",
    );
    return existing;
  }

  const firstAdmin = await auth.api.listUsers({
    query: { limit: 1, filterField: "role", filterValue: "admin" },
  });

  const adminUser = firstAdmin.users[0];
  if (!adminUser) {
    throw new Error(
      "No admin user found. Run `pnpm script:create-admin` first.",
    );
  }

  const organization = await auth.api.createOrganization({
    body: {
      name: EGGFLAME_NAME,
      slug: EGGFLAME_SLUG,
      userId: adminUser.id,
    },
  });

  logger.info(
    { organizationId: organization?.id },
    "Eggflame workspace created",
  );

  return organization;
}

(async () => {
  try {
    await seedEggflameWorkspace();
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
})();
