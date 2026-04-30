import { z } from "zod";
import { addressSchema } from "@/features/brands/schema";

export const platformSettingsSchema = z.object({
  legalName: z.string().min(1, "Legal name is required"),
  address: addressSchema.optional(),
  taxId: z.string().optional(),
  taxIdType: z.string().optional(),
});

export type PlatformSettingsInput = z.infer<typeof platformSettingsSchema>;
