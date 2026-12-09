"use server";

import { getOrganizationBySlug } from "@/features/admins/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const EGGFLAME_SLUG = "eggflame";
const EGGFLAME_NAME = "Eggflame";
const EGGFLAME_LEGAL_NAME = "Eggflame";

async function ensurePlatformRow(organizationId: string) {
  const existingPlatform = await db.platform.findUnique({
    where: { organizationId },
  });
  if (existingPlatform) {
    logger.info({ organizationId }, "Platform row already exists; skipping");
    return existingPlatform;
  }

  // If a Brand row exists for the admin org from a prior seed, drop it so
  // this organization is a clean Platform subtype.
  const existingBrand = await db.brand.findUnique({
    where: { organizationId },
  });
  if (existingBrand) {
    await db.brand.delete({ where: { organizationId } });
    logger.info(
      { organizationId, brandId: existingBrand.id },
      "Removed legacy Brand row from admin organization",
    );
  }

  const platform = await db.platform.create({
    data: {
      organizationId,
      legalName: EGGFLAME_LEGAL_NAME,
    },
  });
  logger.info(
    { organizationId, platformId: platform.id },
    "Platform row created",
  );
  return platform;
}

async function seedEggflameWorkspace() {
  const existing = await getOrganizationBySlug(EGGFLAME_SLUG);
  if (existing) {
    logger.info(
      { organizationId: existing.id },
      "Eggflame workspace already exists; ensuring Platform row",
    );
    await ensurePlatformRow(existing.id);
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

  if (!organization) {
    throw new Error("Failed to create Eggflame organization");
  }

  await ensurePlatformRow(organization.id);

  logger.info(
    { organizationId: organization.id },
    "Eggflame workspace created",
  );

  return organization;
}

void (async () => {
  try {
    await seedEggflameWorkspace();
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
})();
