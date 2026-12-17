import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import { buildCreatorAccountCreateParams } from "./stripe-account-params";

export type BuyerCustomerProfile = {
  legalName: string;
  contactEmail: string;
  taxId: string | null;
  taxIdType: string | null;
  address: {
    line1: string;
    line2: string | null;
    city: string;
    state: string | null;
    postalCode: string;
    country: string;
  } | null;
};

export async function updateBuyerCustomerEmail({
  stripeAccountId,
  customerId,
  email,
}: {
  stripeAccountId: string;
  customerId: string;
  email: string;
}): Promise<void> {
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets an absolute value, so a repeat converges, see #1065
  await stripe.customers.update(
    customerId,
    { email },
    { stripeAccount: stripeAccountId },
  );
}

export async function createBuyerCustomer({
  stripeAccountId,
  platform,
  idempotencyKey,
}: {
  stripeAccountId: string;
  platform: BuyerCustomerProfile;
  idempotencyKey: string;
}): Promise<Stripe.Customer> {
  return await stripe.customers.create(
    {
      name: platform.legalName,
      email: platform.contactEmail,
      ...(platform.address
        ? {
            address: {
              line1: platform.address.line1,
              line2: platform.address.line2 ?? undefined,
              city: platform.address.city,
              state: platform.address.state ?? undefined,
              postal_code: platform.address.postalCode,
              country: platform.address.country,
            },
          }
        : {}),
      ...(platform.taxId && platform.taxIdType
        ? {
            tax_id_data: [
              {
                type: platform.taxIdType as Stripe.CustomerCreateParams.TaxIdDatum["type"],
                value: platform.taxId,
              },
            ],
          }
        : {}),
      metadata: { role: "platform_buyer" },
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey,
    },
  );
}

export const createStripeAccount = async ({
  creatorId,
  country,
  email,
  organizationId,
  organizationName,
}: {
  creatorId: string;
  country: string;
  email: string;
  organizationId: string;
  organizationName: string;
}) => {
  return stripe.v2.core.accounts.create(
    buildCreatorAccountCreateParams({
      country,
      email,
      organizationId,
      organizationName,
    }),
    {
      idempotencyKey: stripeIdempotencyKey("creator", creatorId, {
        step: "account",
      }),
    },
  );
};

// v2 retrieve returns a minimal account by default; we need configurations
// (capability statuses) and requirements (outstanding user actions) to derive
// verification and denormalize identity.
const ACCOUNT_INCLUDE = [
  "identity",
  "requirements",
  "configuration.merchant",
  "configuration.recipient",
  "defaults",
] as const;

export const getStripeAccount = async (stripeAccountId: string) => {
  return stripe.v2.core.accounts.retrieve(stripeAccountId, {
    include: [...ACCOUNT_INCLUDE],
  });
};

export const createStripeAccountOnboardingLink = async ({
  stripeAccountId,
  returnUrl,
  refreshUrl,
}: {
  stripeAccountId: string;
  returnUrl: string;
  refreshUrl: string;
}) => {
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: a link works once, so a replay would hand back a used link, see #1065
  return stripe.v2.core.accountLinks.create({
    account: stripeAccountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        return_url: returnUrl,
        refresh_url: refreshUrl,
      },
    },
  });
};
