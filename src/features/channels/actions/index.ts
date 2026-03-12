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
import { ActionError, authActionClient } from "@/lib/server-actions";

export const getChannelsAction = authActionClient
  .inputSchema(getChannelsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const channels = await getChannelsByOrganization(
      ctx.organization.id,
      parsedInput,
    );

    return channels;
  });

export const getChannelAction = authActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const channel = await getChannelById(
      parsedInput.id,
      ctx.organization.id,
    );

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });

export const createChannelAction = authActionClient
  .inputSchema(createChannelSchema)
  .action(async ({ parsedInput, ctx }) => {
    const channel = await createChannel(
      ctx.organization.id,
      parsedInput,
    );

    return channel;
  });

export const updateChannelAction = authActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      data: updateChannelSchema,
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const channel = await updateChannel(
      parsedInput.id,
      ctx.organization.id,
      parsedInput.data,
    );

    if (!channel) {
      throw new ActionError("Channel not found or you don't have permission");
    }

    return channel;
  });

export const deleteChannelAction = authActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const channel = await deleteChannel(
      parsedInput.id,
      ctx.organization.id,
    );

    if (!channel) {
      throw new ActionError("Channel not found or you don't have permission");
    }

    return channel;
  });
