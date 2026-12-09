import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/organization", () => ({
  getBrandForMember: vi.fn(async () => ({
    id: "brd_1",
    organizationId: "org_1",
    stripeCustomerId: null,
    organization: { id: "org_1", name: "Northwind Labs" },
  })),
}));
vi.mock("@/features/brands/db", () => ({
  updateBrand: vi.fn(async () => {
    throw new Error("write conflict");
  }),
}));

import { brandUpdateBillingInfoAction } from "@/features/brand-app/actions/update-billing-info";
import { setActor } from "@/test/actor";

describe("brandUpdateBillingInfoAction when the database fails", () => {
  it("reports a failed save with a support reference", async () => {
    setActor({ role: "user" });

    const result = await brandUpdateBillingInfoAction({
      billingEmail: "accounts@northwind.example.test",
      billingAddress: {
        line1: "1 Main St",
        city: "Austin",
        postalCode: "73301",
        country: "US",
      },
      taxId: "",
      taxIdType: "",
    });

    expect(result?.serverError).toMatch(
      /^Billing info save failed\. Contact support with reference \S+\.$/,
    );
  });
});
