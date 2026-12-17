import { describe, expect, it } from "vitest";
import { adminSaveBillingInfoAction } from "@/features/brands/actions/admin-save-billing-info";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";
import { fake } from "../stripe";
import { brandOf, stripeTaxIds } from "./scenario";

const UPDATE_CUSTOMER = "POST /v1/customers/:id";
const DELETE_TAX_ID = "DELETE /v1/customers/:customer/tax_ids/:id";
const CREATE_TAX_ID = "POST /v1/tax_ids";

const ADDRESS = {
  line1: "1 Main St",
  city: "Berlin",
  postalCode: "10115",
  country: "DE",
};

async function germanBrand(
  options: {
    stripe?: boolean;
    taxIds?: { type: string; value: string }[];
  } = {},
) {
  const customerId =
    options.stripe === false
      ? null
      : await fake.client.seedCustomer({ taxIds: options.taxIds ?? [] });
  const brand = await seedBrand({
    stripeCustomerId: customerId,
    billingAddress: { ...ADDRESS, line2: null, state: null },
    taxId: "DE123456789",
  });
  await prisma.brand.update({
    where: { id: brand.brandId },
    data: { taxIdType: "eu_vat" },
  });
  return { ...brand, customerId };
}

function input(
  organizationId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    organizationId,
    billingEmail: "billing@acme.test",
    billingAddress: ADDRESS,
    taxId: "DE123456789",
    taxIdType: "eu_vat",
    currency: "EUR",
    paymentTerms: 30,
    ...overrides,
  };
}

async function finalizedInvoice(brandId: string, status: string | null) {
  const creator = await seedCreator();
  const campaign = await seedCampaign(brandId, [
    { creatorId: creator.creatorId },
  ]);
  await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_${campaign.campaignId}`,
      brandId,
      campaignId: campaign.campaignId,
      stripeInvoiceStatus: status,
    },
  });
}

describe("adminSaveBillingInfoAction", () => {
  it("syncs the address, email and tax exemption to Stripe and saves the billing info", async () => {
    const brand = await germanBrand();

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, {
        billingAddress: { ...ADDRESS, line2: " Floor 3 ", state: " BE " },
        paymentTerms: 45,
      }),
    );

    expect(result).toEqual({ data: { success: true } });
    expect(fake.services.lastRequest(UPDATE_CUSTOMER)?.input).toEqual({
      address: {
        line1: "1 Main St",
        line2: "Floor 3",
        city: "Berlin",
        state: "BE",
        postal_code: "10115",
        country: "DE",
      },
      tax_exempt: "reverse",
      email: "billing@acme.test",
    });
    expect(await brandOf(brand.organizationId)).toMatchObject({
      billingEmail: "billing@acme.test",
      billingAddress: {
        line1: "1 Main St",
        line2: "Floor 3",
        city: "Berlin",
        state: "BE",
        postalCode: "10115",
        country: "DE",
      },
      taxId: "DE123456789",
      taxIdType: "eu_vat",
      currency: "EUR",
      paymentTerms: 45,
    });
  });

  it("clears line2 and state in Stripe and stores them as null when emptied", async () => {
    const brand = await germanBrand();

    await adminSaveBillingInfoAction(
      input(brand.organizationId, {
        billingAddress: { ...ADDRESS, line2: "", state: "   " },
      }),
    );

    expect(fake.services.lastRequest(UPDATE_CUSTOMER)?.input).toMatchObject({
      address: { line2: "", state: "" },
    });
    expect((await brandOf(brand.organizationId)).billingAddress).toMatchObject({
      line2: null,
      state: null,
    });
  });

  it("re-creates a Tax ID that the brand has but Stripe lacks", async () => {
    const brand = await germanBrand();

    await adminSaveBillingInfoAction(input(brand.organizationId));

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE123456789" },
    ]);
  });

  it("saving the same tax id twice leaves one tax id on the customer", async () => {
    const brand = await germanBrand();

    await adminSaveBillingInfoAction(input(brand.organizationId));
    await adminSaveBillingInfoAction(input(brand.organizationId));

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE123456789" },
    ]);
    expect(fake.services.requests(CREATE_TAX_ID)).toHaveLength(1);
  });

  it("leaves an unchanged Tax ID that Stripe holds alone", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "eu_vat", value: "DE123456789" }],
    });

    await adminSaveBillingInfoAction(
      input(brand.organizationId, { taxIdType: "" }),
    );

    expect(fake.services.requests(DELETE_TAX_ID)).toEqual([]);
    expect(fake.services.requests(CREATE_TAX_ID)).toEqual([]);
    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE123456789" },
    ]);
  });

  it("replaces every Stripe Tax ID when the Tax ID changes", async () => {
    const brand = await germanBrand({
      taxIds: [
        { type: "eu_vat", value: "DE123456789" },
        { type: "de_stn", value: "1234567890" },
      ],
    });

    await adminSaveBillingInfoAction(
      input(brand.organizationId, { taxId: "DE999999999" }),
    );

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE999999999" },
    ]);
    expect((await brandOf(brand.organizationId)).taxId).toBe("DE999999999");
  });

  it("treats a Tax ID type change alone as a change", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "de_stn", value: "DE123456789" }],
    });

    await adminSaveBillingInfoAction(input(brand.organizationId));

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE123456789" },
    ]);
  });

  it("removes the Stripe Tax ID without a new one when it is emptied", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "eu_vat", value: "DE123456789" }],
    });

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, {
        billingAddress: { ...ADDRESS, country: "US" },
        taxId: "",
        taxIdType: "",
      }),
    );

    expect(result).toEqual({ data: { success: true } });
    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([]);
    expect(fake.services.requests(CREATE_TAX_ID)).toEqual([]);
    expect(await brandOf(brand.organizationId)).toMatchObject({
      taxId: null,
      taxIdType: null,
    });
  });

  it("carries on when deleting an old Stripe Tax ID fails", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "eu_vat", value: "DE123456789" }],
    });
    fake.services.failNext(DELETE_TAX_ID);

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, { taxId: "DE999999999" }),
    );

    expect(result).toEqual({ data: { success: true } });
    expect(fake.services.requests(CREATE_TAX_ID)).toHaveLength(1);
    expect((await brandOf(brand.organizationId)).taxId).toBe("DE999999999");
  });

  it("saves a brand without a Stripe customer without calling Stripe", async () => {
    const brand = await germanBrand({ stripe: false });

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, { paymentTerms: 14 }),
    );

    expect(result).toEqual({ data: { success: true } });
    expect(fake.services.requests()).toEqual([]);
    expect((await brandOf(brand.organizationId)).paymentTerms).toBe(14);
  });

  it("changes nothing when the Stripe sync fails", async () => {
    const brand = await germanBrand();
    const before = await brandOf(brand.organizationId);
    fake.services.failNext(UPDATE_CUSTOMER);

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, { paymentTerms: 45 }),
    );

    expect(result?.serverError).toMatch(
      /^Stripe billing sync failed\. Contact support with reference \S+\.$/,
    );
    expect(await brandOf(brand.organizationId)).toEqual(before);
  });

  describe("currency", () => {
    it.each([
      ["open", "open"],
      ["paid", "paid"],
    ])("is locked once an invoice is %s", async (_, status) => {
      const brand = await germanBrand();
      await finalizedInvoice(brand.brandId, status);

      const result = await adminSaveBillingInfoAction(
        input(brand.organizationId, { currency: "USD" }),
      );

      expect(result).toEqual({
        serverError:
          "Currency is locked by the first finalized invoice and cannot be changed.",
      });
      expect(fake.services.requests()).toEqual([]);
      expect((await brandOf(brand.organizationId)).currency).toBe("EUR");
    });

    it.each([
      ["only draft invoices", "draft"],
      ["invoices not yet sent to Stripe", null],
    ])("can change while the brand has %s", async (_, status) => {
      const brand = await germanBrand();
      await finalizedInvoice(brand.brandId, status);
      const other = await seedBrand();
      await finalizedInvoice(other.brandId, "open");

      const result = await adminSaveBillingInfoAction(
        input(brand.organizationId, { currency: "USD" }),
      );

      expect(result).toEqual({ data: { success: true } });
      expect((await brandOf(brand.organizationId)).currency).toBe("USD");
    });

    it("can be saved unchanged after an invoice is finalized", async () => {
      const brand = await germanBrand();
      await finalizedInvoice(brand.brandId, "open");

      const result = await adminSaveBillingInfoAction(
        input(brand.organizationId, { paymentTerms: 60 }),
      );

      expect(result).toEqual({ data: { success: true } });
      expect((await brandOf(brand.organizationId)).paymentTerms).toBe(60);
    });
  });

  it("rejects an unknown brand", async () => {
    const result = await adminSaveBillingInfoAction(
      input("000000000000000000000000"),
    );

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(fake.services.requests()).toEqual([]);
  });

  it("allows a blank Tax ID outside the EU", async () => {
    const brand = await germanBrand();

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, {
        billingAddress: { ...ADDRESS, country: "US" },
        taxId: "",
        taxIdType: "",
      }),
    );

    expect(result).toEqual({ data: { success: true } });
  });

  it.each([
    ["a blank Tax ID for an EU country", { taxId: "   " }],
    ["payment terms over 365 days", { paymentTerms: 400 }],
  ])("rejects %s", async (_, override) => {
    const brand = await germanBrand();
    const before = await brandOf(brand.organizationId);

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId, override),
    );

    expect(result).toHaveProperty("validationErrors");
    expect(await brandOf(brand.organizationId)).toEqual(before);
  });

  describe("invoice recipients", () => {
    it("the form refuses invalid addresses and the billing email, and removes duplicates", async () => {
      const brand = await germanBrand();
      const before = await brandOf(brand.organizationId);

      for (const invoiceRecipients of [
        ["finance@acme.test", "not-an-email"],
        ["finance@acme.test", " BILLING@acme.test "],
      ]) {
        const refused = await adminSaveBillingInfoAction(
          input(brand.organizationId, { invoiceRecipients }),
        );
        expect(refused).toHaveProperty("validationErrors.invoiceRecipients");
      }
      expect(await brandOf(brand.organizationId)).toEqual(before);
      expect(fake.services.requests()).toEqual([]);

      const saved = await adminSaveBillingInfoAction(
        input(brand.organizationId, {
          invoiceRecipients: [
            " Finance@acme.test",
            "finance@acme.test",
            "ops@acme.test",
            "",
          ],
        }),
      );

      expect(saved).toEqual({ data: { success: true } });
      expect((await brandOf(brand.organizationId)).invoiceRecipients).toEqual([
        "finance@acme.test",
        "ops@acme.test",
      ]);
    });

    it("removes every recipient when the list is emptied, and keeps them when it is left out", async () => {
      const brand = await germanBrand();
      await adminSaveBillingInfoAction(
        input(brand.organizationId, { invoiceRecipients: ["ops@acme.test"] }),
      );

      await adminSaveBillingInfoAction(input(brand.organizationId));
      expect((await brandOf(brand.organizationId)).invoiceRecipients).toEqual([
        "ops@acme.test",
      ]);

      await adminSaveBillingInfoAction(
        input(brand.organizationId, { invoiceRecipients: [] }),
      );
      expect((await brandOf(brand.organizationId)).invoiceRecipients).toEqual(
        [],
      );
    });
  });

  it("refuses non-admins", async () => {
    const brand = await germanBrand();
    setActor({ role: "user" });

    const result = await adminSaveBillingInfoAction(
      input(brand.organizationId),
    );

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(fake.services.requests()).toEqual([]);
  });
});
