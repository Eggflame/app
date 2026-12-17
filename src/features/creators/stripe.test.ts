import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

vi.mock("./stripe-account-params", () => ({
  buildCreatorAccountCreateParams: vi.fn(),
}));

import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  type BuyerCustomerProfile,
  createBuyerCustomer,
  createStripeAccount,
  createStripeAccountOnboardingLink,
  getStripeAccount,
  updateBuyerCustomerEmail,
} from "./stripe";
import { buildCreatorAccountCreateParams } from "./stripe-account-params";

function platformProfile(
  overrides: Partial<BuyerCustomerProfile> = {},
): BuyerCustomerProfile {
  return {
    legalName: "Eggflame BV",
    contactEmail: "billing@eggflame.com",
    taxId: "NL123",
    taxIdType: "eu_vat",
    address: {
      line1: "Main St 1",
      line2: null,
      city: "Amsterdam",
      state: null,
      postalCode: "1011 AB",
      country: "NL",
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("updateBuyerCustomerEmail", () => {
  it("updates the customer email on the connected account", async () => {
    await updateBuyerCustomerEmail({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      email: "billing@eggflame.com",
    });

    expect(stripe.customers.update).toHaveBeenCalledWith(
      "cus_1",
      { email: "billing@eggflame.com" },
      { stripeAccount: "acct_1" },
    );
  });
});

describe("createBuyerCustomer", () => {
  it("creates the platform buyer customer on the connected account with the idempotency key", async () => {
    resolve(stripe.customers.create, {
      id: "cus_buyer",
    });

    const result = await createBuyerCustomer({
      stripeAccountId: "acct_1",
      platform: platformProfile(),
      idempotencyKey: "creator-cr_1-buyer-customer",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      {
        name: "Eggflame BV",
        email: "billing@eggflame.com",
        address: {
          line1: "Main St 1",
          line2: undefined,
          city: "Amsterdam",
          state: undefined,
          postal_code: "1011 AB",
          country: "NL",
        },
        tax_id_data: [{ type: "eu_vat", value: "NL123" }],
        metadata: { role: "platform_buyer" },
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "creator-cr_1-buyer-customer",
      },
    );
    expect(result).toEqual({ id: "cus_buyer" });
  });

  it("omits the address when the platform has none", async () => {
    resolve(stripe.customers.create, {});

    await createBuyerCustomer({
      stripeAccountId: "acct_1",
      platform: platformProfile({ address: null }),
      idempotencyKey: "key",
    });

    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ address: expect.anything() }),
      expect.anything(),
    );
  });

  it("omits tax_id_data when the tax id or its type is missing", async () => {
    resolve(stripe.customers.create, {});

    await createBuyerCustomer({
      stripeAccountId: "acct_1",
      platform: platformProfile({ taxId: null }),
      idempotencyKey: "key",
    });
    await createBuyerCustomer({
      stripeAccountId: "acct_1",
      platform: platformProfile({ taxIdType: null }),
      idempotencyKey: "key",
    });

    for (const call of vi.mocked(stripe.customers.create).mock.calls) {
      expect(call[0]).not.toHaveProperty("tax_id_data");
    }
  });
});

describe("createStripeAccount", () => {
  it("builds the v2 account params and forwards them to Stripe under the creator's key", async () => {
    const params = { marker: "built-params" };
    vi.mocked(buildCreatorAccountCreateParams).mockReturnValue(params as never);
    resolve(stripe.v2.core.accounts.create, {
      id: "acct_new",
    });

    const result = await createStripeAccount({
      creatorId: "creator_1",
      country: "NL",
      email: "creator@example.com",
      organizationId: "org_cr",
      organizationName: "Ada Creates",
    });

    expect(buildCreatorAccountCreateParams).toHaveBeenCalledWith({
      country: "NL",
      email: "creator@example.com",
      organizationId: "org_cr",
      organizationName: "Ada Creates",
    });
    expect(stripe.v2.core.accounts.create).toHaveBeenCalledWith(params, {
      idempotencyKey: "creator-creator_1-account",
    });
    expect(result).toEqual({ id: "acct_new" });
  });
});

describe("getStripeAccount", () => {
  it("retrieves the account with identity, requirements, configurations and defaults included", async () => {
    resolve(stripe.v2.core.accounts.retrieve, {
      id: "acct_1",
    });

    const result = await getStripeAccount("acct_1");

    expect(stripe.v2.core.accounts.retrieve).toHaveBeenCalledWith("acct_1", {
      include: [
        "identity",
        "requirements",
        "configuration.merchant",
        "configuration.recipient",
        "defaults",
      ],
    });
    expect(result).toEqual({ id: "acct_1" });
  });
});

describe("createStripeAccountOnboardingLink", () => {
  it("creates an onboarding link", async () => {
    resolve(stripe.v2.core.accountLinks.create, {
      url: "https://connect.stripe.com/setup/x",
    });

    const result = await createStripeAccountOnboardingLink({
      stripeAccountId: "acct_1",
      returnUrl: "https://app/return",
      refreshUrl: "https://app/refresh",
    });

    expect(stripe.v2.core.accountLinks.create).toHaveBeenCalledWith({
      account: "acct_1",
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          return_url: "https://app/return",
          refresh_url: "https://app/refresh",
        },
      },
    });
    expect(result).toEqual({ url: "https://connect.stripe.com/setup/x" });
  });
});
