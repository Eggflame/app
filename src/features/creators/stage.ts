export const CREATOR_STAGES = [
  "invited",
  "onboarding",
  "stripe_pending",
  "verified",
] as const;

export type CreatorStage = (typeof CREATOR_STAGES)[number];

export const CREATOR_STAGE_LABELS: Record<CreatorStage, string> = {
  invited: "Invited",
  onboarding: "Onboarding",
  stripe_pending: "Stripe pending",
  verified: "Verified",
};

export interface CreatorStageFacts {
  hasPassword: boolean;
  hasStripeAccount: boolean;
  stripeVerified: boolean;
}

export function deriveCreatorStage(facts: CreatorStageFacts): CreatorStage {
  if (!facts.hasPassword) return "invited";
  if (!facts.hasStripeAccount) return "onboarding";
  if (!facts.stripeVerified) return "stripe_pending";
  return "verified";
}
