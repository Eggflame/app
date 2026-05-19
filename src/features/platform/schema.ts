import { z } from "zod";

const platformAddressSchema = z.object({
  line1: z.string().optional(),
  line2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
});

export const platformSettingsSchema = z.object({
  legalName: z.string().min(1, "Legal name is required"),
  contactEmail: z
    .string()
    .email("Enter a valid email")
    .optional()
    .or(z.literal("")),
  address: platformAddressSchema.optional(),
  taxId: z.string().optional(),
  taxIdType: z.string().optional(),
});

export type PlatformSettingsInput = z.infer<typeof platformSettingsSchema>;
