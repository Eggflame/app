"use server";

import { ObjectId } from "bson";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

async function createAdminApiKey({ userId }: { userId: string }) {
  const apiKey = await auth.api.createApiKey({
    body: {
      name: "Admin API Key",
      userId: new ObjectId(userId),
      permissions: {
        campaigns: ["all"],
      },
    },
  });

  logger.info(apiKey);
}

(async () => {
  logger.info("Creating admin API key");
  try {
    await createAdminApiKey({
      userId: "699447d5ac9592e5d85fa34e",
    });
    logger.info("Admin API key created successfully");
  } catch (error) {
    logger.error(error);
  }
})();
