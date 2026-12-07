import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";
import { brandUpdateBillingInfoAction } from "./update-billing-info";

const VALID_INPUT = {
  billingEmail: "billing@vectorbase.dev",
  billingAddress: {
    line1: "Torstrasse 140",
    city: "Berlin",
    postalCode: "10119",
    country: "DE",
  },
  taxId: "DE314159265",
  taxIdType: "eu_vat",
};

function setBrandMember(overrides: Record<string, unknown> = {}) {
  setActor({
    role: "user",
    user: { id: "usr_maya", email: "maya@vectorbase.dev", name: "Maya" },
    session: { id: "ses_1", activeOrganizationId: "org_vb" },
  });
  resolve(db.brand.findFirst, {
    id: "brd_vb",
    organizationId: "org_vb",
    stripeCustomerId: "cus_vb",
    billingEmail: "old@vectorbase.dev",
    billingAddress: null,
    taxId: "DE314159265",
    taxIdType: "eu_vat",
    currency: "EUR",
    paymentTerms: 30,
    organization: { id: "org_vb", name: "Vectorbase" },
    ...overrides,
  });
}

describe("brandUpdateBillingInfoAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setBrandMember();
    resolve(db.brand.update, { id: "brd_vb" });
    resolve(stripe.customers.update, {});
    resolve(stripe.customers.listTaxIds, { data: [] });
    resolve(stripe.customers.deleteTaxId, {});
    resolve(stripe.taxIds.create, {});
  });

  it("rejects signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("rejects admin users", async () => {
    setActor({ role: "admin" });

    const result = await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("rejects users without a brand", async () => {
    resolve(db.brand.findFirst, null);

    const result = await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("requires a tax id for an EU billing country", async () => {
    const result = await brandUpdateBillingInfoAction({
      ...VALID_INPUT,
      taxId: "   ",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(stripe.customers.update).not.toHaveBeenCalled();
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("syncs Stripe before updating the database and never writes currency or paymentTerms", async () => {
    const result = await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    const stripeOrder = vi.mocked(stripe.customers.update).mock
      .invocationCallOrder[0];
    const dbOrder = vi.mocked(db.brand.update).mock.invocationCallOrder[0];
    expect(stripeOrder).toBeLessThan(dbOrder);

    expect(db.brand.update).toHaveBeenCalledWith({
      where: { id: "brd_vb" },
      data: {
        billingEmail: "billing@vectorbase.dev",
        billingAddress: {
          line1: "Torstrasse 140",
          line2: null,
          city: "Berlin",
          state: null,
          postalCode: "10119",
          country: "DE",
        },
        taxId: "DE314159265",
        taxIdType: "eu_vat",
      },
    });
  });

  it("aborts before writing the database when Stripe sync fails", async () => {
    vi.mocked(stripe.customers.update).mockRejectedValue(
      new Error("network down"),
    );

    const result = await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(result).toMatchObject({
      serverError: expect.stringContaining("Stripe billing sync failed"),
    });
    expect(db.brand.update).not.toHaveBeenCalled();
  });

  it("brand billing save (brand app) re-creates a Tax ID that the DB has but Stripe lacks", async () => {
    await brandUpdateBillingInfoAction(VALID_INPUT);

    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "eu_vat",
      value: "DE314159265",
      owner: { type: "customer", customer: "cus_vb" },
    });
  });

  it("recreates Stripe tax id when taxId changes", async () => {
    resolve(stripe.customers.listTaxIds, { data: [{ id: "txi_old" }] });

    await brandUpdateBillingInfoAction({
      ...VALID_INPUT,
      taxId: "DE999999999",
    });

    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith(
      "cus_vb",
      "txi_old",
    );
    expect(stripe.taxIds.create).toHaveBeenCalledWith({
      type: "eu_vat",
      value: "DE999999999",
      owner: { type: "customer", customer: "cus_vb" },
    });
  });

  it("sends line2 and state to Stripe and saves them to the database", async () => {
    const result = await brandUpdateBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: "  Suite 400 ",
        state: " Berlin ",
      },
    });

    expect(result).toEqual({ data: { success: true } });
    expect(stripe.customers.update).toHaveBeenCalledWith("cus_vb", {
      address: {
        line1: "Torstrasse 140",
        line2: "Suite 400",
        city: "Berlin",
        state: "Berlin",
        postal_code: "10119",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@vectorbase.dev",
    });
    expect(db.brand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          billingAddress: {
            line1: "Torstrasse 140",
            line2: "Suite 400",
            city: "Berlin",
            state: "Berlin",
            postalCode: "10119",
            country: "DE",
          },
        }),
      }),
    );
  });

  it("clears line2 and state when submitted as empty strings", async () => {
    const result = await brandUpdateBillingInfoAction({
      ...VALID_INPUT,
      billingAddress: {
        ...VALID_INPUT.billingAddress,
        line2: "",
        state: "   ",
      },
    });

    expect(result).toEqual({ data: { success: true } });
    expect(stripe.customers.update).toHaveBeenCalledWith("cus_vb", {
      address: {
        line1: "Torstrasse 140",
        line2: "",
        city: "Berlin",
        state: "",
        postal_code: "10119",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@vectorbase.dev",
    });
    expect(db.brand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          billingAddress: {
            line1: "Torstrasse 140",
            line2: null,
            city: "Berlin",
            state: null,
            postalCode: "10119",
            country: "DE",
          },
        }),
      }),
    );
  });
});
