"use server";

import { z } from "zod";
import {
  createChannel,
  deleteChannel,
  getChannelById,
  getChannelsByOrganization,
  updateChannel,
} from "@/features/channels/db";
import {
  createChannelSchema,
  getChannelsSchema,
  updateChannelSchema,
} from "@/features/channels/schemas";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

// --- channel actions (creator) ---

export const getChannelsAction = creatorActionClient
  .inputSchema(getChannelsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const channels = await getChannelsByOrganization(
      ctx.organization.id,
      parsedInput,
    );

    return channels;
  });

export const getChannelAction = creatorActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const channel = await getChannelById(parsedInput.id, ctx.organization.id);

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });

export const createChannelAction = creatorActionClient
  .inputSchema(createChannelSchema)
  .action(async ({ parsedInput, ctx }) => {
    const channel = await createChannel(ctx.organization.id, parsedInput);

    return channel;
  });

export const updateChannelAction = creatorActionClient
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

export const deleteChannelAction = creatorActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const channel = await deleteChannel(parsedInput.id, ctx.organization.id);

    if (!channel) {
      throw new ActionError("Channel not found or you don't have permission");
    }

    return channel;
  });
