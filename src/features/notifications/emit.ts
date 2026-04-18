import {
  type EmitNotificationInput,
  emitNotificationSchema,
} from "@/features/notifications/schema";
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
        type: parsed.data.type,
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
