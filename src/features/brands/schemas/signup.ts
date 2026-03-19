import { z } from "zod";
import { addressSchema } from "./onboarding";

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
