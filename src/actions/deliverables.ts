"use server";

import { z } from "zod";
import {
  createDeliverable,
  deleteDeliverable,
  getDeliverableById,
  getDeliverablesByOrganization,
  updateDeliverable,
} from "@/db/deliverables";
import {
  createDeliverableSchema,
  getDeliverablesSchema,
  updateDeliverableSchema,
} from "@/schemas/deliverables";
import { ActionError, authActionClient } from "./client";

export const getDeliverablesAction = authActionClient
  .inputSchema(getDeliverablesSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const deliverables = await getDeliverablesByOrganization(
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const deliverable = await getDeliverableById(
      parsedInput.id,
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const deliverable = await createDeliverable(
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const deliverable = await updateDeliverable(
      parsedInput.id,
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const deliverable = await deleteDeliverable(
      parsedInput.id,
      session.activeOrganizationId,
    );

    if (!deliverable) {
      throw new ActionError(
        "Deliverable not found or you don't have permission",
      );
    }

    return deliverable;
  });
