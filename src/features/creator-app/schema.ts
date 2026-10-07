import { z } from "zod";
import { channelEntrySchema } from "@/features/creators/schema";
import { STRIPE_CONNECT_COUNTRY_CODES } from "@/features/creators/stripe-supported-countries";

export const creatorNameSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
});

export const yourNameSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
});

export const countrySchema = z.object({
  country: z.enum(STRIPE_CONNECT_COUNTRY_CODES, "Choose a supported country"),
});

export const channelsSchema = z.object({
  channels: z.array(channelEntrySchema).min(1, "Add at least one channel"),
});

export type ChannelsInput = z.infer<typeof channelsSchema>;
