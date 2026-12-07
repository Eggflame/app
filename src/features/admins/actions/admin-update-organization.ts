"use server";

import { z } from "zod";
import { getOrganizationById, updateOrganization } from "@/features/admins/db";
import type { Organization } from "@/generated/prisma/client";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const updateOrganizationSchema = z.object({
  id: z.string(),
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE)
    .optional(),
  internalNotes: z.string().max(50_000).nullable().optional(),
});

function toNullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export const adminUpdateOrganizationAction = adminActionClient
  .inputSchema(updateOrganizationSchema)
  .action(async ({ parsedInput }) => {
    const existing = await getOrganizationById(parsedInput.id);

    if (!existing) {
      throw new ActionError("Organization not found");
    }

    const data: Partial<Omit<Organization, "id" | "createdAt">> = {};
    if (parsedInput.name !== undefined) {
      data.name = parsedInput.name;
    }
    if (parsedInput.internalNotes !== undefined) {
      data.internalNotes = toNullable(parsedInput.internalNotes ?? "");
    }

    const updated = await updateOrganization(parsedInput.id, data);

    return updated;
  });
