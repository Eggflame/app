import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./stripe", () => ({
  NL_VAT_TAX_RATE_ROLE: "nl_vat",
  listActiveInclusiveTaxRates: vi.fn(),
  createInclusiveNlVatTaxRate: vi.fn(),
}));

import { resolve } from "@/test/helpers";
import { ensureNlVatTaxRate } from "./nl-vat-tax-rate";
import {
  createInclusiveNlVatTaxRate,
  listActiveInclusiveTaxRates,
} from "./stripe";

const creator = { id: "cr_1", stripeAccountId: "acct_1" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ensureNlVatTaxRate", () => {
  it("returns the rate the app tagged earlier and skips creation", async () => {
    resolve(listActiveInclusiveTaxRates, [
      { id: "txr_theirs", metadata: {} },
      { id: "txr_ours", metadata: { role: "nl_vat" } },
    ]);

    expect(await ensureNlVatTaxRate({ creator })).toBe("txr_ours");
    expect(listActiveInclusiveTaxRates).toHaveBeenCalledWith({
      stripeAccountId: "acct_1",
    });
    expect(createInclusiveNlVatTaxRate).not.toHaveBeenCalled();
  });

  it("creates the rate keyed on the creator when only untagged rates exist", async () => {
    resolve(listActiveInclusiveTaxRates, [{ id: "txr_theirs", metadata: {} }]);
    resolve(createInclusiveNlVatTaxRate, { id: "txr_new" });

    expect(await ensureNlVatTaxRate({ creator })).toBe("txr_new");
    expect(createInclusiveNlVatTaxRate).toHaveBeenCalledWith({
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });
  });
});
