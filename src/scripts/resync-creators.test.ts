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
vi.mock("@/lib/prisma");

import { getCreatorsWithStripeAccounts } from "@/features/creators/db";
import { getStripeAccount } from "@/features/creators/stripe";
import {
  deriveTaxFieldsFromAccount,
  handleAccountUpdated,
} from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";
import { main } from "./resync-creators";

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

describe("resync-creators script", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(getCreatorsWithStripeAccounts, creators());
    resolve(handleAccountUpdated, undefined);
  });

  it("calls handleAccountUpdated for every creator with a Stripe account", async () => {
    process.argv = ["node", "resync-creators.ts"];

    await main();

    expect(handleAccountUpdated).toHaveBeenCalledTimes(1);
    expect(handleAccountUpdated).toHaveBeenCalledWith("acct_1");
    expect(getStripeAccount).not.toHaveBeenCalled();
  });

  it("skips creators without a Stripe account", async () => {
    process.argv = ["node", "resync-creators.ts"];

    await main();

    expect(handleAccountUpdated).not.toHaveBeenCalledWith(null);
  });

  it("only fetches and logs in dry-run mode, without writing", async () => {
    resolve(getStripeAccount, { id: "acct_1" });
    vi.mocked(deriveTaxFieldsFromAccount).mockReturnValue({
      taxIdTypes: ["nl_kvk", "nl_vat"],
      taxCountry: "NL",
    });
    process.argv = ["node", "resync-creators.ts", "--dry-run"];

    await main();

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
