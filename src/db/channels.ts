import { db } from "@/lib/prisma";
import type {
  ChannelSchemaOptions,
  CreateChannelInput,
  UpdateChannelInput,
} from "@/schemas/channels";

export const getChannelsByOrganization = async (
  organizationId: string,
  options: ChannelSchemaOptions,
) => {
  const channels = await db.channel.findMany({
    where: {
      organizationId,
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

  return channels;
};

export const getChannelById = async (id: string, organizationId: string) => {
  const channel = await db.channel.findFirst({
    where: {
      id,
      organizationId,
    },
  });

  return channel;
};

export const createChannel = async (
  organizationId: string,
  data: CreateChannelInput,
) => {
  const channel = await db.channel.create({
    data: {
      platform: data.platform,
      handle: data.handle,
      url: data.url,
      organizationId,
    },
  });

  return channel;
};

export const updateChannel = async (
  id: string,
  organizationId: string,
  data: UpdateChannelInput,
) => {
  // Verify ownership before updating
  const existing = await db.channel.findFirst({
    where: {
      id,
      organizationId,
    },
  });

  if (!existing) {
    return null;
  }

  const channel = await db.channel.update({
    where: { id },
    data: {
      ...(data.platform !== undefined && { platform: data.platform }),
      ...(data.handle !== undefined && { handle: data.handle }),
      ...(data.url !== undefined && { url: data.url }),
    },
  });

  return channel;
};

export const deleteChannel = async (id: string, organizationId: string) => {
  // Verify ownership before deleting
  const existing = await db.channel.findFirst({
    where: {
      id,
      organizationId,
    },
  });

  if (!existing) {
    return null;
  }

  await db.channel.delete({
    where: { id },
  });

  return existing;
};
