import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/organization", () => ({
  getBrandByOrganizationId: vi.fn(async () => ({
    id: "brd_1",
    currency: "EUR",
    stripeCustomerId: null,
  })),
}));
vi.mock("@/features/brands/db", () => ({
  isBrandCurrencyLocked: vi.fn(async () => false),
  updateBrand: vi.fn(async () => {
    throw new Error("write conflict");
  }),
}));

import { adminSaveBillingInfoAction } from "@/features/brands/actions/admin-save-billing-info";

describe("adminSaveBillingInfoAction when the database fails", () => {
  it("reports a failed save with a support reference", async () => {
    const result = await adminSaveBillingInfoAction({
      organizationId: "org_1",
      billingEmail: "billing@acme.test",
      billingAddress: {
        line1: "1 Main St",
        city: "Austin",
        postalCode: "73301",
        country: "US",
      },
      taxId: "",
      taxIdType: "",
      currency: "EUR",
      paymentTerms: 30,
    });

    expect(result?.serverError).toMatch(
      /^Billing info save failed\. Contact support with reference \S+\.$/,
    );
  });
});
