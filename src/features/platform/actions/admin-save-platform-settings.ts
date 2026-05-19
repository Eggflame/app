"use server";

import { addressSchema } from "@/features/brands/schema";
import { platformSettingsSchema } from "@/features/platform/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminSavePlatformSettingsAction = adminActionClient
  .inputSchema(platformSettingsSchema)
  .action(async ({ parsedInput }) => {
    const { legalName, contactEmail, address, taxId, taxIdType } = parsedInput;

    const anyAddressFieldFilled =
      address &&
      Object.values(address).some(
        (v) => typeof v === "string" && v.trim() !== "",
      );
    let normalizedAddress: ReturnType<typeof addressSchema.parse> | null = null;
    if (anyAddressFieldFilled) {
      const parsed = addressSchema.safeParse(address);
      if (!parsed.success) {
        throw new ActionError(
          "Address is incomplete. Fill all required address fields or leave them all blank.",
        );
      }
      normalizedAddress = parsed.data;
    }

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
          contactEmail: contactEmail || null,
          address: normalizedAddress
            ? {
                line1: normalizedAddress.line1,
                line2: normalizedAddress.line2 ?? null,
                city: normalizedAddress.city,
                state: normalizedAddress.state ?? null,
                postalCode: normalizedAddress.postalCode,
                country: normalizedAddress.country,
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
