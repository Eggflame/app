import { hasPassword } from "@/features/auth/db";
import type { Address } from "@/generated/prisma/client";
import type { BillingInfoData, BrandOnboardingData } from "../schemas/onboarding";

export async function getBrandOnboardingState(
  userId: string,
  billingAddress: Address | null,
  taxId: string | null,
) {
  const userHasPassword = await hasPassword(userId);

  let billingInfo: BillingInfoData | undefined;
  if (billingAddress) {
    billingInfo = {
      billingAddress: {
        line1: billingAddress.line1,
        line2: billingAddress.line2 ?? undefined,
        city: billingAddress.city,
        state: billingAddress.state ?? undefined,
        postalCode: billingAddress.postalCode,
        country: billingAddress.country,
      },
      taxId: taxId ?? undefined,
    };
  }

  let initialStep = 0;
  if (userHasPassword) {
    initialStep = 1;
    if (billingInfo) {
      initialStep = 2;
    }
  }

  const initialData: BrandOnboardingData = { billingInfo };

  return { initialStep, initialData };
}
