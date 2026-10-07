"use server";

import { updateOrganization } from "@/features/admins/db";
import { creatorNameSchema } from "@/features/creator-app/schema";
import { creatorActionClient } from "@/lib/safe-action";

export const updateCreatorNameAction = creatorActionClient
  .inputSchema(creatorNameSchema)
  .action(async ({ parsedInput, ctx }) => {
    const updated = await updateOrganization(ctx.organization.id, {
      name: parsedInput.name,
    });
    return { name: updated.name };
  });
