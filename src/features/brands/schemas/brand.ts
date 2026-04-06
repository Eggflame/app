import { z } from "zod";

// --- onboarding schemas ---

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

// --- signup schemas ---

export const brandSignupSchema = z
  .object({
    ownerName: z.string().min(2, "Name must be at least 2 characters"),
    email: z.email("Invalid email address"),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .regex(/[A-Z]/, "Must include an uppercase letter")
      .regex(/[0-9]/, "Must include a number")
      .regex(/[!@#$%^&*(),.?":{}|<>]/, "Must include a special character"),
    confirmPassword: z.string(),
    companyName: z
      .string()
      .min(2, "Company name must be at least 2 characters"),
    slug: z.string().min(2, "Slug must be at least 2 characters"),
    billingAddress: addressSchema,
    taxId: z.string().min(1, "Tax ID is required"),
  })
  .check((ctx) => {
    if (ctx.value.password !== ctx.value.confirmPassword) {
      ctx.issues.push({
        code: "custom",
        input: ctx.value.confirmPassword,
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });

export type BrandSignupData = z.infer<typeof brandSignupSchema>;
