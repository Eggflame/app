import { z } from "zod";
import { createChannelSchema } from "@/features/creators/schema";
import { STRIPE_CONNECT_COUNTRY_CODES } from "@/features/creators/stripe-supported-countries";

export const onboardingProfileSchema = z.object({
  creatorName: z.string().trim().min(1, "Enter the name brands know you by"),
  yourName: z.string().trim().min(1, "Enter your full name"),
  country: z.enum(STRIPE_CONNECT_COUNTRY_CODES, "Choose your country"),
});

export const completeOnboardingSchema = onboardingProfileSchema.extend({
  channels: z.array(createChannelSchema).min(1, "Add at least one channel"),
});

export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;
