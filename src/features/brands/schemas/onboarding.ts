import { z } from "zod";

export const addressSchema = z.object({
  line1: z.string().min(1, "Address line 1 is required"),
  line2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().optional(),
  postalCode: z.string().min(1, "Postal code is required"),
  country: z.string().min(1, "Country is required"),
});

export const billingInfoSchema = z.object({
  billingAddress: addressSchema,
  taxId: z.string().min(1, "Tax ID is required"),
});

export type BillingInfoData = z.infer<typeof billingInfoSchema>;

export type BrandOnboardingData = {
  billingInfo?: BillingInfoData;
};
