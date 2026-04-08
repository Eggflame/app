import { z } from "zod";

// --- onboarding schemas ---


const CREATIVE_NICHES = [
  "artificial-intelligence",
  "machine-learning",
  "data-science",
  "data-engineering",
  "software-engineering",
  "web-development",
  "mobile-development",
  "cloud-computing",
  "cybersecurity",
  "devops",
  "blockchain",
  "robotics",
  "product-management",
  "other",
] as const;

export const creatorIdentitySchema = z.object({
  niche: z.enum(CREATIVE_NICHES, {
    message: "Select your primary creative niche",
  }),
  bio: z.string().max(300, "Bio must be 300 characters or less").optional(),
  websiteUrl: z.url("Enter a valid URL").optional().or(z.literal("")),
});

const socialAccountSchema = z.object({
  platform: z.string().min(1, "Platform is required"),
  username: z.string().optional(),
  profileUrl: z.url("Enter a valid URL").optional().or(z.literal("")),
});

export const channelPortfolioSchema = z.object({
  accounts: z.array(socialAccountSchema),
});

export type CreatorIdentityData = z.infer<typeof creatorIdentitySchema>;
export type ChannelPortfolioData = z.infer<typeof channelPortfolioSchema>;
export type CreativeNiche = (typeof CREATIVE_NICHES)[number];
export { CREATIVE_NICHES };

export type CreatorOnboardingData = {
  creatorIdentity?: CreatorIdentityData;
  channelPortfolio?: ChannelPortfolioData;
};
