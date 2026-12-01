import { z } from "zod";

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for the key")
    .max(64, "Use 64 characters or fewer"),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

export const revokeApiKeySchema = z.object({
  keyId: z.string().min(1),
});

export const adminRevokeApiKeySchema = revokeApiKeySchema.extend({
  organizationId: z.string().min(1),
});
