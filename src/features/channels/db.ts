import type {
  ChannelSchemaOptions,
  CreateChannelInput,
  UpdateChannelInput,
} from "@/features/channels/schemas";
import { db } from "@/lib/prisma";

export const getChannelsByOrganization = async (
  organizationId: string,
  options: ChannelSchemaOptions,
) => {
  const channels = await db.channel.findMany({
    where: { organizationId },
    take: options.pageSize,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    ...(options.sort &&
      options.order && {
        orderBy: { [options.sort]: options.order },
      }),
  });
  return channels;
};

export const getChannelById = async (id: string, organizationId: string) => {
  return await db.channel.findFirst({
    where: { id, organizationId },
  });
};

export const createChannel = async (
  organizationId: string,
  data: CreateChannelInput,
) => {
  return await db.channel.create({
    data: {
      platform: data.platform,
      handle: data.handle,
      url: data.url,
      organizationId,
    },
  });
};

export const updateChannel = async (
  id: string,
  organizationId: string,
  data: UpdateChannelInput,
) => {
  const existing = await db.channel.findFirst({
    where: { id, organizationId },
  });
  if (!existing) return null;

  return await db.channel.update({
    where: { id },
    data: {
      ...(data.platform !== undefined && { platform: data.platform }),
      ...(data.handle !== undefined && { handle: data.handle }),
      ...(data.url !== undefined && { url: data.url }),
    },
  });
};

export const deleteChannel = async (id: string, organizationId: string) => {
  const existing = await db.channel.findFirst({
    where: { id, organizationId },
  });
  if (!existing) return null;

  await db.channel.delete({ where: { id } });
  return existing;
};
