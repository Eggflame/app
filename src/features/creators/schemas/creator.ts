import { z } from "zod";

// --- onboarding schemas ---

export const accountSecuritySchema = z
  .object({
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .regex(/[A-Z]/, "Must include an uppercase letter")
      .regex(/[0-9]/, "Must include a number")
      .regex(/[!@#$%^&*(),.?":{}|<>]/, "Must include a special character"),
    confirmPassword: z.string(),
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

export type AccountSecurityData = z.infer<typeof accountSecuritySchema>;
export type CreatorIdentityData = z.infer<typeof creatorIdentitySchema>;
export type ChannelPortfolioData = z.infer<typeof channelPortfolioSchema>;
export type CreativeNiche = (typeof CREATIVE_NICHES)[number];
export { CREATIVE_NICHES };

export type CreatorOnboardingData = {
  creatorIdentity?: CreatorIdentityData;
  channelPortfolio?: ChannelPortfolioData;
  userHasPassword?: boolean;
};
