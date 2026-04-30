import { emitNotificationToOrganizationOwners } from "@/features/notifications/emit";
import type { EmitNotificationInput } from "@/features/notifications/schema";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";

export type EmitAdminEventInput = Omit<EmitNotificationInput, "userId">;

/**
 * Resolves the single Platform organisation and emits a notification to
 * its owners. Admin-bound events should go through this helper so we have
 * one canonical path for routing notifications to the platform inbox.
 *
 * If no Platform row exists, this logs a warning and returns without
 * throwing — callers should not have their primary work blocked by the
 * absence of an admin inbox.
 */
export async function emitAdminEvent(input: EmitAdminEventInput) {
  const platform = await getPlatform();
  if (!platform) {
    logger.warn(
      { input },
      "emitAdminEvent: no Platform row found; skipping admin notification",
    );
    return null;
  }

  return emitNotificationToOrganizationOwners(platform.organizationId, input);
}
