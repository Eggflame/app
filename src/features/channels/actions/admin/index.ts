"use server";

import { z } from "zod";
import {
  createChannel,
  deleteChannel,
  updateChannel,
} from "@/features/channels/db";
import {
  getChannelById,
  getChannelsByOrganization,
} from "@/features/channels/db";
import {
  createChannelSchema,
  getChannelsSchema,
  updateChannelSchema,
} from "@/features/channels/schemas";
import { ActionError, adminActionClient } from "@/lib/server-actions";

export const adminGetChannelsAction = adminActionClient
  .inputSchema(
    getChannelsSchema.extend({
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...filter } = parsedInput;

    const channels = await getChannelsByOrganization(organizationId, filter);

    return channels;
  });

export const adminGetChannelAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const channel = await getChannelById(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });

export const adminCreateChannelAction = adminActionClient
  .inputSchema(
    createChannelSchema.extend({
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...data } = parsedInput;

    const channel = await createChannel(organizationId, data);

    return channel;
  });

export const adminUpdateChannelAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      data: updateChannelSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const channel = await updateChannel(
      parsedInput.id,
      parsedInput.organizationId,
      parsedInput.data,
    );

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });

export const adminDeleteChannelAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const channel = await deleteChannel(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });
