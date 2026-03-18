"use server";

import { z } from "zod";
import {
  createDeliverable,
  deleteDeliverable,
  updateDeliverable,
} from "@/features/campaigns/db";
import {
  getDeliverableById,
  getDeliverablesByOrganization,
} from "@/features/campaigns/db";
import {
  createDeliverableSchema,
  getDeliverablesSchema,
  updateDeliverableSchema,
} from "@/features/campaigns/schemas/deliverables";
import { ActionError, adminActionClient } from "@/lib/server-actions";

export const adminGetDeliverablesAction = adminActionClient
  .inputSchema(
    getDeliverablesSchema.extend({
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { creatorId, ...filter } = parsedInput;

    const deliverables = await getDeliverablesByOrganization(
      creatorId,
      filter,
    );

    return deliverables;
  });

export const adminGetDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
      expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await getDeliverableById(
      parsedInput.id,
      parsedInput.creatorId,
      { expand: parsedInput.expand },
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const adminCreateDeliverableAction = adminActionClient
  .inputSchema(
    createDeliverableSchema.extend({
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { creatorId, ...data } = parsedInput;

    const deliverable = await createDeliverable(creatorId, data);

    return deliverable;
  });

export const adminUpdateDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
      data: updateDeliverableSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await updateDeliverable(
      parsedInput.id,
      parsedInput.creatorId,
      parsedInput.data,
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const adminDeleteDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await deleteDeliverable(
      parsedInput.id,
      parsedInput.creatorId,
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });
