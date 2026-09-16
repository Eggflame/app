import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  ensureNlVatTaxRate,
  NL_VAT_TAX_RATE_EXCLUSIVE_ROLE,
  NL_VAT_TAX_RATE_ROLE,
} from "./nl-vat-tax-rate";

function buildRate(overrides: { id: string; metadata?: { role: string } }) {
  return { metadata: {}, ...overrides };
}

describe("ensureNlVatTaxRate", () => {
  it("picks the existing rate matching role and inclusive flag", async () => {
    resolve(stripe.taxRates.list, {
      data: [
        buildRate({ id: "txr_other", metadata: { role: "something_else" } }),
        buildRate({
          id: "txr_match",
          metadata: { role: NL_VAT_TAX_RATE_ROLE },
        }),
      ],
    });

    const id = await ensureNlVatTaxRate({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });

    expect(id).toBe("txr_match");
    expect(stripe.taxRates.create).not.toHaveBeenCalled();
  });

  it("creates a rate when none matches", async () => {
    resolve(stripe.taxRates.list, { data: [] });
    resolve(stripe.taxRates.create, buildRate({ id: "txr_new" }));

    const id = await ensureNlVatTaxRate({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });

    expect(id).toBe("txr_new");
    expect(stripe.taxRates.create).toHaveBeenCalledWith(
      {
        display_name: "BTW",
        percentage: 21,
        inclusive: true,
        country: "NL",
        tax_type: "vat",
        metadata: { role: NL_VAT_TAX_RATE_ROLE },
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
      },
    );
  });

  it("lists without a stripeAccount option for the platform account", async () => {
    resolve(stripe.taxRates.list, { data: [] });
    resolve(stripe.taxRates.create, buildRate({ id: "txr_platform" }));

    await ensureNlVatTaxRate({
      inclusive: true,
      idempotencyKey: "platform-nl-vat-tax-rate",
    });

    expect(stripe.taxRates.list).toHaveBeenCalledWith({
      active: true,
      inclusive: true,
      limit: 100,
    });
    expect(stripe.taxRates.create).toHaveBeenCalledWith(
      {
        display_name: "BTW",
        percentage: 21,
        inclusive: true,
        country: "NL",
        tax_type: "vat",
        metadata: { role: NL_VAT_TAX_RATE_ROLE },
      },
      { idempotencyKey: "platform-nl-vat-tax-rate" },
    );
  });

  it("lists with a stripeAccount option for a connected account", async () => {
    resolve(stripe.taxRates.list, { data: [] });
    resolve(stripe.taxRates.create, buildRate({ id: "txr_connected" }));

    await ensureNlVatTaxRate({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });

    expect(stripe.taxRates.list).toHaveBeenCalledWith(
      { active: true, inclusive: true, limit: 100 },
      { stripeAccount: "acct_1" },
    );
  });

  it("uses the exclusive role when inclusive is false", async () => {
    resolve(stripe.taxRates.list, { data: [] });
    resolve(stripe.taxRates.create, buildRate({ id: "txr_exclusive" }));

    await ensureNlVatTaxRate({
      inclusive: false,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate-exclusive",
    });

    expect(stripe.taxRates.list).toHaveBeenCalledWith(
      { active: true, inclusive: false, limit: 100 },
      { stripeAccount: "acct_1" },
    );
    expect(stripe.taxRates.create).toHaveBeenCalledWith(
      expect.objectContaining({
        inclusive: false,
        metadata: { role: NL_VAT_TAX_RATE_EXCLUSIVE_ROLE },
      }),
      {
        stripeAccount: "acct_1",
        idempotencyKey: "creator-cr_1-nl-vat-tax-rate-exclusive",
      },
    );
  });
});
