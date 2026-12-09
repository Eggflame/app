import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { deriveTaxFieldsFromAccount } from "@/features/creators/webhooks";

function accountWith(identity: unknown) {
  return { identity } as Stripe.V2.Core.Account;
}

describe("deriveTaxFieldsFromAccount", () => {
  it("reads nothing from an account with no identity", () => {
    expect(deriveTaxFieldsFromAccount(accountWith(undefined))).toEqual({
      taxIdTypes: [],
      taxCountry: null,
    });
  });

  it("reads no country from an identity without one", () => {
    expect(
      deriveTaxFieldsFromAccount(
        accountWith({ individual: { id_numbers: [{ type: "de_stn" }] } }),
      ),
    ).toEqual({ taxIdTypes: ["de_stn"], taxCountry: null });
  });

  it("reads business ID types when there is no individual", () => {
    expect(
      deriveTaxFieldsFromAccount(
        accountWith({
          country: "nl",
          business_details: { id_numbers: [{ type: "nl_kvk" }] },
        }),
      ),
    ).toEqual({ taxIdTypes: ["nl_kvk"], taxCountry: "NL" });
  });
});
