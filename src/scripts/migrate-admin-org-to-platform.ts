"use server";

/**
 * Migrates the admin organization from a `Brand` subtype to a `Platform`
 * subtype. Existing admin users, members, and sessions stay attached to the
 * same `organizationId` — only the subtype row is swapped.
 *
 * The admin organization is identified as the organization whose members
 * include a user with `role = "admin"`. There is exactly one such organization
 * in production. We pick the first one to migrate.
 *
 * Idempotent: re-running skips orgs that already have a Platform row, and
 * exits early if there's no admin org with a Brand to migrate.
 *
 * Run with: `pnpm tsx src/scripts/migrate-admin-org-to-platform.ts`
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const PLATFORM_LEGAL_NAME = "Eggflame";

// The admin organization is identified by its well-known slug created by
// `script:create-admin` and `script:seed-workspace`.
const ADMIN_ORG_SLUGS = ["admin-organization"];

async function migrate() {
  const adminOrgs = await db.organization.findMany({
    where: { slug: { in: ADMIN_ORG_SLUGS } },
    select: { id: true, name: true, slug: true },
  });

  if (adminOrgs.length === 0) {
    logger.info(
      { slugs: ADMIN_ORG_SLUGS },
      "No admin organization found by slug; nothing to migrate",
    );
    return;
  }

  for (const org of adminOrgs) {
    const organizationId = org.id;
    const existingPlatform = await db.platform.findUnique({
      where: { organizationId },
    });
    if (existingPlatform) {
      logger.info(
        { organizationId, platformId: existingPlatform.id },
        "Organization already has a Platform row; skipping",
      );
      continue;
    }

    const existingBrand = await db.brand.findUnique({
      where: { organizationId },
    });
    if (existingBrand) {
      const campaignCount = await db.campaign.count({
        where: { brandId: existingBrand.id },
      });
      const invoiceCount = await db.invoice.count({
        where: { brandId: existingBrand.id },
      });
      if (campaignCount > 0 || invoiceCount > 0) {
        logger.warn(
          {
            organizationId,
            brandId: existingBrand.id,
            campaignCount,
            invoiceCount,
          },
          "Admin organization Brand row has campaigns/invoices; leaving Brand in place (dev only) and creating Platform row alongside it. In production this should be a clean delete + create.",
        );
      } else {
        await db.brand.delete({ where: { organizationId } });
        logger.info(
          { organizationId, brandId: existingBrand.id },
          "Deleted Brand row on admin organization",
        );
      }
    }

    const legalName = org.name ?? PLATFORM_LEGAL_NAME;

    const platform = await db.platform.create({
      data: { organizationId, legalName },
    });
    logger.info(
      { organizationId, platformId: platform.id, legalName },
      "Created Platform row on admin organization",
    );
  }
}

(async () => {
  try {
    await migrate();
    process.exit(0);
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
})();
