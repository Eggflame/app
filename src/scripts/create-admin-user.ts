"use server";

import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const PLATFORM_ORG_NAME = "Eggflame";
const PLATFORM_ORG_SLUG = "eggflame";
const PLATFORM_LEGAL_NAME = "Eggflame";

async function createAdminUser({
  name,
  password,
  email,
}: {
  name: string;
  password: string;
  email: string;
}) {
  const { user } = await auth.api.createUser({
    body: {
      name,
      password,
      email,
      role: "admin",
    },
  });

  const organization = await auth.api.createOrganization({
    body: {
      name: PLATFORM_ORG_NAME,
      slug: PLATFORM_ORG_SLUG,
      userId: user.id,
    },
  });

  if (!organization) {
    throw new Error("Failed to create platform organization");
  }

  await db.platform.create({
    data: {
      organizationId: organization.id,
      legalName: PLATFORM_LEGAL_NAME,
    },
  });
}

void (async () => {
  logger.info("Creating admin user");
  try {
    await createAdminUser({
      name: "Admin User",
      password: "HelloWorld123!",
      email: "admin@eggflame.com",
    });
    logger.info("Admin user created successfully");
  } catch (error) {
    logger.error(error);
  }
})();
