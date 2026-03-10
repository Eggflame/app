import { db } from "@/lib/prisma";
import type {
  CreateDeliverableInput,
  DeliverableSchemaOptions,
  UpdateDeliverableInput,
} from "@/schemas/deliverables";

export const getDeliverablesByOrganization = async (
  organizationId: string,
  options: DeliverableSchemaOptions,
) => {
  const deliverables = await db.deliverable.findMany({
    where: {
      creatorId: organizationId,
    },
    include: {
      campaign: options.expand?.includes("campaign") ?? false,
      creator: options.expand?.includes("creator") ?? false,
      channel: options.expand?.includes("channel") ?? false,
    },
    take: options.pageSize,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    ...(options.sort &&
      options.order && {
        orderBy: {
          [options.sort]: options.order,
        },
      }),
  });

  return deliverables;
};

export const getDeliverableById = async (
  id: string,
  organizationId: string,
  options?: Pick<DeliverableSchemaOptions, "expand">,
) => {
  const deliverable = await db.deliverable.findFirst({
    where: {
      id,
      creatorId: organizationId,
    },
    include: {
      campaign: options?.expand?.includes("campaign") ?? false,
      creator: options?.expand?.includes("creator") ?? false,
      channel: options?.expand?.includes("channel") ?? false,
    },
  });

  return deliverable;
};

export const createDeliverable = async (
  organizationId: string,
  data: CreateDeliverableInput,
) => {
  const deliverable = await db.deliverable.create({
    data: {
      title: data.title,
      description: data.description,
      status: data.status ?? "pending",
      dueDate: data.dueDate,
      amount: data.amount,
      campaignId: data.campaignId,
      creatorId: organizationId,
      channelId: data.channelId,
    },
    include: {
      campaign: true,
      creator: true,
      channel: true,
    },
  });

  return deliverable;
};

export const updateDeliverable = async (
  id: string,
  organizationId: string,
  data: UpdateDeliverableInput,
) => {
  // Verify ownership before updating
  const existing = await db.deliverable.findFirst({
    where: {
      id,
      creatorId: organizationId,
    },
  });

  if (!existing) {
    return null;
  }

  const deliverable = await db.deliverable.update({
    where: { id },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
      ...(data.amount !== undefined && { amount: data.amount }),
      ...(data.campaignId !== undefined && { campaignId: data.campaignId }),
      ...(data.channelId !== undefined && { channelId: data.channelId }),
    },
    include: {
      campaign: true,
      creator: true,
      channel: true,
    },
  });

  return deliverable;
};

export const deleteDeliverable = async (id: string, organizationId: string) => {
  // Verify ownership before deleting
  const existing = await db.deliverable.findFirst({
    where: {
      id,
      creatorId: organizationId,
    },
  });

  if (!existing) {
    return null;
  }

  await db.deliverable.delete({
    where: { id },
  });

  return existing;
};

export const countDeliverables = async () => {
  return await db.deliverable.count();
};
