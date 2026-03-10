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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const channels = await getChannelsByOrganization(
      session.activeOrganizationId,
      parsedInput,
    );

    return channels;
  });

export const getChannelAction = authActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const channel = await getChannelById(
      parsedInput.id,
      session.activeOrganizationId,
    );

    if (!channel) {
      throw new ActionError("Channel not found");
    }

    return channel;
  });

export const createChannelAction = authActionClient
  .inputSchema(createChannelSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const channel = await createChannel(
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const channel = await updateChannel(
      parsedInput.id,
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const channel = await deleteChannel(
      parsedInput.id,
      session.activeOrganizationId,
    );

    if (!channel) {
      throw new ActionError("Channel not found or you don't have permission");
    }

    return channel;
  });
