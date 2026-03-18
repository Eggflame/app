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
import { ActionError, authActionClient } from "@/lib/server-actions";

export const getDeliverablesAction = authActionClient
  .inputSchema(getDeliverablesSchema)
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverables = await getDeliverablesByOrganization(
      creatorId,
      parsedInput,
    );

    return deliverables;
  });

export const getDeliverableAction = authActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await getDeliverableById(
      parsedInput.id,
      creatorId,
      { expand: parsedInput.expand },
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const createDeliverableAction = authActionClient
  .inputSchema(createDeliverableSchema)
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await createDeliverable(
      creatorId,
      parsedInput,
    );

    return deliverable;
  });

export const updateDeliverableAction = authActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      data: updateDeliverableSchema,
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await updateDeliverable(
      parsedInput.id,
      creatorId,
      parsedInput.data,
    );

    if (!deliverable) {
      throw new ActionError(
        "Deliverable not found or you don't have permission",
      );
    }

    return deliverable;
  });

export const deleteDeliverableAction = authActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await deleteDeliverable(
      parsedInput.id,
      creatorId,
    );

    if (!deliverable) {
      throw new ActionError(
        "Deliverable not found or you don't have permission",
      );
    }

    return deliverable;
  });
