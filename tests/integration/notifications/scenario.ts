import type { NotificationType } from "@/generated/prisma/enums";
import { prisma } from "../../helpers/db";
import { seedOrganizationMember, uniqueSuffix } from "../../helpers/seed";
import { ADMIN_EMAIL } from "../../setup/sandbox";

export async function adminUserId() {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: ADMIN_EMAIL },
  });
  return admin.id;
}

export async function anotherUserId() {
  const organization = await prisma.organization.create({
    data: {
      name: "Other",
      slug: `other-${uniqueSuffix()}`,
      createdAt: new Date(),
    },
  });
  const member = await seedOrganizationMember(organization.id, "owner");
  return member.userId;
}

export interface NotificationSeed {
  readAt?: Date;
  createdAt?: Date;
  type?: NotificationType;
  title?: string;
  entity?: string;
  entityId?: string;
}

/** Writes a notification row. Unread rows leave `readAt` unset, as the app does. */
export async function seedNotification(
  userId: string,
  seed: NotificationSeed = {},
) {
  const row = await prisma.notification.create({
    data: {
      userId,
      type: seed.type ?? "generic",
      title: seed.title ?? "Something happened",
      ...(seed.readAt ? { readAt: seed.readAt } : {}),
      ...(seed.createdAt ? { createdAt: seed.createdAt } : {}),
      ...(seed.entity ? { entity: seed.entity } : {}),
      ...(seed.entityId ? { entityId: seed.entityId } : {}),
    },
  });
  return row.id;
}

export async function notificationsOf(userId: string) {
  return await prisma.notification.findMany({
    where: { userId },
    orderBy: { id: "asc" },
  });
}
