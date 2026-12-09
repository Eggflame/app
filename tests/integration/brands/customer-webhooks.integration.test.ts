import { describe, expect, it } from "vitest";
import { prisma } from "../../helpers/db";
import { seedBrand } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";

const LIST_TAX_IDS = "GET /v1/customers/:customer/tax_ids";

const STORED_ADDRESS = {
  line1: "1 Old Street",
  line2: "Floor 2",
  city: "Berlin",
  state: "BE",
  postalCode: "10115",
  country: "DE",
};

const NEW_ADDRESS = {
  line1: "10 New Road",
  line2: null,
  city: "Munich",
  state: null,
  postal_code: "80331",
  country: "DE",
};

async function brandWithCustomer(
  options: {
    taxIds?: { type: string; value: string }[];
    billingAddress?: typeof STORED_ADDRESS | null;
  } = {},
) {
  const customerId = await fake.client.seedCustomer({
    taxIds: options.taxIds ?? [{ type: "eu_vat", value: "DE123456789" }],
  });
  const brand = await seedBrand({
    stripeCustomerId: customerId,
    billingEmail: "old@acme.test",
    billingAddress:
      options.billingAddress === undefined
        ? STORED_ADDRESS
        : options.billingAddress,
    taxId: "DE000000000",
  });
  return { ...brand, customerId };
}

async function brand(brandId: string) {
  return await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
}

function customerUpdated(id: string, fields: Record<string, unknown> = {}) {
  return deliverWebhook("customer.updated", {
    id,
    object: "customer",
    email: "billing@acme.test",
    address: NEW_ADDRESS,
    ...fields,
  });
}

function taxIdEvent(type: string, customer: unknown) {
  return deliverWebhook(type, {
    id: "txi_event",
    object: "tax_id",
    customer,
    type: "eu_vat",
    value: "DE123456789",
  });
}

describe("customer.updated", () => {
  it("mirrors the email, the address and the first Stripe Tax ID onto the brand", async () => {
    const seeded = await brandWithCustomer();
    const other = await brandWithCustomer();

    const { status } = await customerUpdated(seeded.customerId);

    expect(status).toBe(200);
    expect(await brand(seeded.brandId)).toMatchObject({
      billingEmail: "billing@acme.test",
      billingAddress: {
        line1: "10 New Road",
        line2: null,
        city: "Munich",
        state: null,
        postalCode: "80331",
        country: "DE",
      },
      taxId: "DE123456789",
      taxIdType: "eu_vat",
    });
    expect(await brand(other.brandId)).toMatchObject({
      billingEmail: "old@acme.test",
      taxId: "DE000000000",
    });
  });

  it("mirrors line2 and state when Stripe has them", async () => {
    const seeded = await brandWithCustomer();

    await customerUpdated(seeded.customerId, {
      address: { ...NEW_ADDRESS, line2: "Suite 8", state: "BY" },
    });

    expect((await brand(seeded.brandId)).billingAddress).toMatchObject({
      line2: "Suite 8",
      state: "BY",
    });
  });

  it("keeps the stored required fields that Stripe left empty and clears line2 and state", async () => {
    const seeded = await brandWithCustomer();

    await customerUpdated(seeded.customerId, {
      address: {
        line1: null,
        line2: "",
        city: null,
        state: "",
        postal_code: null,
        country: null,
      },
    });

    expect((await brand(seeded.brandId)).billingAddress).toEqual({
      ...STORED_ADDRESS,
      line2: null,
      state: null,
    });
  });

  it("falls back to empty strings when neither Stripe nor the brand has an address", async () => {
    const seeded = await brandWithCustomer({ billingAddress: null });

    await customerUpdated(seeded.customerId, {
      address: {
        line1: null,
        line2: null,
        city: null,
        state: null,
        postal_code: null,
        country: null,
      },
    });

    expect((await brand(seeded.brandId)).billingAddress).toEqual({
      line1: "",
      line2: null,
      city: "",
      state: null,
      postalCode: "",
      country: "",
    });
  });

  it("keeps the address and email when the customer has none", async () => {
    const seeded = await brandWithCustomer();

    await customerUpdated(seeded.customerId, { email: null, address: null });

    expect(await brand(seeded.brandId)).toMatchObject({
      billingEmail: "old@acme.test",
      billingAddress: STORED_ADDRESS,
      taxId: "DE123456789",
    });
  });

  it("clears the brand's Tax ID when Stripe has none", async () => {
    const seeded = await brandWithCustomer({ taxIds: [] });
    await prisma.brand.update({
      where: { id: seeded.brandId },
      data: { taxIdType: "eu_vat" },
    });

    await customerUpdated(seeded.customerId, { email: null, address: null });

    expect(await brand(seeded.brandId)).toMatchObject({
      taxId: null,
      taxIdType: null,
    });
  });

  it("ignores a customer that belongs to no brand", async () => {
    const seeded = await brandWithCustomer();
    const before = await brand(seeded.brandId);
    const logged = captureLogs();

    const { status } = await customerUpdated("cus_unknown");

    expect(status).toBe(200);
    expect(fake.services.requests(LIST_TAX_IDS)).toEqual([]);
    expect(await brand(seeded.brandId)).toEqual(before);
    expect(logged()).toContain("customer.updated: no matching brand, ignoring");
    expect(logged()).toContain("cus_unknown");
  });

  it("still writes the email and address when listing Tax IDs fails", async () => {
    const seeded = await brandWithCustomer();
    fake.services.failNext(LIST_TAX_IDS);

    const { status } = await customerUpdated(seeded.customerId);

    expect(status).toBe(200);
    expect(await brand(seeded.brandId)).toMatchObject({
      billingEmail: "billing@acme.test",
      billingAddress: { line1: "10 New Road" },
      taxId: "DE000000000",
    });
  });

  it("writes nothing when listing Tax IDs fails and nothing else changed", async () => {
    const seeded = await brandWithCustomer();
    const before = await brand(seeded.brandId);
    fake.services.failNext(LIST_TAX_IDS);
    const logged = captureLogs();

    await customerUpdated(seeded.customerId, { email: null, address: null });

    expect(await brand(seeded.brandId)).toEqual(before);
    expect(logged()).toContain("customer.updated: failed to list tax ids");
    expect(logged()).toContain(seeded.customerId);
    expect(logged()).not.toContain("Synced brand");
  });
});

describe.each([
  "customer.tax_id.created",
  "customer.tax_id.updated",
  "customer.tax_id.deleted",
])("%s", (type) => {
  it("mirrors the customer's first Stripe Tax ID onto the brand", async () => {
    const seeded = await brandWithCustomer({
      taxIds: [{ type: "eu_vat", value: "FR987654321" }],
    });
    const other = await brandWithCustomer();

    const { status } = await taxIdEvent(type, seeded.customerId);

    expect(status).toBe(200);
    expect(await brand(seeded.brandId)).toMatchObject({
      taxId: "FR987654321",
      taxIdType: "eu_vat",
    });
    expect((await brand(other.brandId)).taxId).toBe("DE000000000");
  });

  it("reads the customer id from an expanded customer", async () => {
    const seeded = await brandWithCustomer();

    await taxIdEvent(type, { id: seeded.customerId, object: "customer" });

    expect((await brand(seeded.brandId)).taxId).toBe("DE123456789");
  });

  it("clears the Tax ID when the customer has none left", async () => {
    const seeded = await brandWithCustomer({ taxIds: [] });

    await taxIdEvent(type, seeded.customerId);

    expect(await brand(seeded.brandId)).toMatchObject({
      taxId: null,
      taxIdType: null,
    });
  });

  it("does nothing without a customer or for an unknown one", async () => {
    const seeded = await brandWithCustomer();
    const before = await brand(seeded.brandId);

    expect((await taxIdEvent(type, null)).status).toBe(200);
    expect((await taxIdEvent(type, "cus_unknown")).status).toBe(200);

    expect(fake.services.requests(LIST_TAX_IDS)).toEqual([]);
    expect(await brand(seeded.brandId)).toEqual(before);
  });

  it("fails so Stripe retries when listing Tax IDs fails", async () => {
    const seeded = await brandWithCustomer();
    const before = await brand(seeded.brandId);
    fake.services.failNext(LIST_TAX_IDS);

    const { status } = await taxIdEvent(type, seeded.customerId);

    expect(status).toBe(500);
    expect(await brand(seeded.brandId)).toEqual(before);
  });
});
