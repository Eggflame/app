import type {
  BillingInfoData,
  BrandOnboardingData,
} from "@/features/brands/schemas";
import type { Address } from "@/generated/prisma/client";

export async function getBrandOnboardingState(
  billingAddress: Address | null,
  taxId: string | null,
) {
  let billingInfo: BillingInfoData | undefined;
  if (billingAddress && taxId) {
    billingInfo = {
      billingAddress: {
        line1: billingAddress.line1,
        line2: billingAddress.line2 ?? undefined,
        city: billingAddress.city,
        state: billingAddress.state ?? undefined,
        postalCode: billingAddress.postalCode,
        country: billingAddress.country,
      },
      taxId,
    };
  }

  let initialStep = 0;
  if (billingInfo) {
    initialStep = 1;
  }

  const initialData: BrandOnboardingData = { billingInfo };

  return { initialStep, initialData };
}
