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
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...filter } = parsedInput;

    const deliverables = await getDeliverablesByOrganization(
      organizationId,
      filter,
    );

    return deliverables;
  });

export const adminGetDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await getDeliverableById(
      parsedInput.id,
      parsedInput.organizationId,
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
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...data } = parsedInput;

    const deliverable = await createDeliverable(organizationId, data);

    return deliverable;
  });

export const adminUpdateDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      data: updateDeliverableSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await updateDeliverable(
      parsedInput.id,
      parsedInput.organizationId,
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
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await deleteDeliverable(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });
