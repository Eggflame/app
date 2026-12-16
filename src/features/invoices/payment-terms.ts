import { addDays } from "date-fns";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";

type CampaignTerms = { paymentTermsDays?: number | null } | null | undefined;
type BrandTerms = { paymentTerms: number | null } | null | undefined;

export function paymentTermsDaysFor(
  campaign: CampaignTerms,
  brand: BrandTerms,
) {
  return (
    campaign?.paymentTermsDays ??
    brand?.paymentTerms ??
    DEFAULT_PAYMENT_TERMS_DAYS
  );
}

export function dueDateFor(
  campaign: CampaignTerms,
  brand: BrandTerms,
  from = new Date(),
) {
  return addDays(from, paymentTermsDaysFor(campaign, brand));
}

export function paymentTermsOverrideFrom(input: string) {
  return input.trim() === "" ? null : Number(input);
}
