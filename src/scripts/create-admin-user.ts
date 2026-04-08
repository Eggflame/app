"use server";

import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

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

  await auth.api.createOrganization({
    body: {
      name: "Admin Organization",
      slug: "admin-organization",
      userId: user.id,
      type: "brand",
    },
  });
}

(async () => {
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
