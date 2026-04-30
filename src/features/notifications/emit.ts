import {
  type EmitNotificationInput,
  emitNotificationSchema,
} from "@/features/notifications/schema";
import type { NotificationType as PrismaNotificationType } from "@/generated/prisma/enums";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

export async function emitNotification(input: EmitNotificationInput) {
  const parsed = emitNotificationSchema.safeParse(input);
  if (!parsed.success) {
    logger.warn(
      { err: parsed.error, input },
      "emitNotification received invalid input; skipping",
    );
    return null;
  }

  try {
    return await db.notification.create({
      data: {
        userId: parsed.data.userId,
        // Cast: the Zod enum is the source of truth for valid notification
        // types. Prisma's generated NotificationType union may briefly lag
        // behind a `pnpm db:generate` after a schema enum addition.
        type: parsed.data.type as PrismaNotificationType,
        title: parsed.data.title,
        body: parsed.data.body ?? null,
        entity: parsed.data.entity ?? null,
        entityId: parsed.data.entityId ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err, input }, "Failed to persist notification");
    return null;
  }
}

export async function emitNotificationToOrganizationOwners(
  organizationId: string,
  payload: Omit<EmitNotificationInput, "userId">,
) {
  const owners = await db.member.findMany({
    where: { organizationId, role: "owner" },
    select: { userId: true },
  });

  return await Promise.all(
    owners.map((o) => emitNotification({ ...payload, userId: o.userId })),
  );
}
