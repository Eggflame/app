import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/creators/db", () => ({
  getCreatorsWithStripeAccounts: vi.fn(),
}));

vi.mock("@/features/creators/stripe", () => ({
  getStripeAccount: vi.fn(),
}));

vi.mock("@/features/creators/webhooks", () => ({
  deriveTaxFieldsFromAccount: vi.fn(),
  handleAccountUpdated: vi.fn(),
}));

vi.mock("@/lib/logger");

import { getCreatorsWithStripeAccounts } from "@/features/creators/db";
import { resyncCreators } from "@/features/creators/resync";
import { getStripeAccount } from "@/features/creators/stripe";
import {
  deriveTaxFieldsFromAccount,
  handleAccountUpdated,
} from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

function creators() {
  return [
    {
      id: "cr_1",
      name: "Dutch Co",
      stripeAccountId: "acct_1",
      stripeVerified: true,
    },
    {
      id: "cr_2",
      name: "No Account",
      stripeAccountId: null,
      stripeVerified: false,
    },
  ];
}

describe("resyncCreators", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(getCreatorsWithStripeAccounts, creators());
    resolve(handleAccountUpdated, undefined);
  });

  it("calls handleAccountUpdated for every creator with a Stripe account", async () => {
    await resyncCreators({ dryRun: false });

    expect(handleAccountUpdated).toHaveBeenCalledTimes(1);
    expect(handleAccountUpdated).toHaveBeenCalledWith("acct_1");
    expect(getStripeAccount).not.toHaveBeenCalled();
  });

  it("skips creators without a Stripe account", async () => {
    await resyncCreators({ dryRun: false });

    expect(handleAccountUpdated).not.toHaveBeenCalledWith(null);
  });

  it("only fetches and logs in dry-run mode, without writing", async () => {
    resolve(getStripeAccount, { id: "acct_1" });
    vi.mocked(deriveTaxFieldsFromAccount).mockReturnValue({
      taxIdTypes: ["nl_kvk", "nl_vat"],
      taxCountry: "NL",
    });

    await resyncCreators({ dryRun: true });

    expect(getStripeAccount).toHaveBeenCalledWith("acct_1");
    expect(handleAccountUpdated).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        creatorId: "cr_1",
        taxIdTypes: ["nl_kvk", "nl_vat"],
        taxCountry: "NL",
      }),
      "[dry-run] Would resync creator",
    );
  });
});
