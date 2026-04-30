"use server";

import { platformSettingsSchema } from "@/features/platform/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminSavePlatformSettingsAction = adminActionClient
  .inputSchema(platformSettingsSchema)
  .action(async ({ parsedInput }) => {
    const { legalName, address, taxId, taxIdType } = parsedInput;

    const platform = await db.platform.findFirst();
    if (!platform) {
      throw new ActionError(
        "No Platform row exists. Run `pnpm script:migrate-admin-org-to-platform` first.",
      );
    }

    try {
      await db.platform.update({
        where: { id: platform.id },
        data: {
          legalName,
          address: address
            ? {
                line1: address.line1,
                line2: address.line2 ?? null,
                city: address.city,
                state: address.state ?? null,
                postalCode: address.postalCode,
                country: address.country,
              }
            : null,
          taxId: taxId || null,
          taxIdType: taxIdType || null,
        },
      });

      logger.info({ platformId: platform.id }, "Platform settings updated");
      return { success: true };
    } catch (error) {
      logger.error({ err: error }, "Failed to update Platform settings");
      throw new ActionError("Failed to save platform settings.");
    }
  });
