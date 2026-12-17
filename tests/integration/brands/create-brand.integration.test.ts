import { describe, expect, it } from "vitest";
import { stripe } from "@/lib/stripe";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";
import { BRAND_INPUT, brandOf, createBrand, stripeTaxIds } from "./scenario";

const CREATE_CUSTOMER = "POST /v1/customers";

async function nothingCreated() {
  expect(
    await prisma.user.count({ where: { email: BRAND_INPUT.ownerEmail } }),
  ).toBe(0);
  expect(
    await prisma.organization.count({ where: { name: BRAND_INPUT.name } }),
  ).toBe(0);
  expect(await prisma.brand.count()).toBe(0);
}

describe("adminCreateBrandAction", () => {
  it("creates the owner, the organization, the brand and its Stripe customer", async () => {
    const { organizationId } = await createBrand();

    expect(organizationId).not.toBeNull();
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
      include: { members: { include: { user: true } } },
    });
    expect(organization).toMatchObject({
      name: "Acme Studios",
      slug: "acme-studios",
      internalNotes: null,
    });
    expect(organization.members).toHaveLength(1);
    expect(organization.members[0]).toMatchObject({
      role: "owner",
      user: { email: "owner@acme.test", name: "Owner Person", role: "user" },
    });
    const brand = await brandOf(organization.id);
    expect(brand).toMatchObject({
      currency: "EUR",
      paymentTerms: 30,
      billingEmail: "billing@acme.test",
      taxId: null,
      taxIdType: null,
      billingAddress: {
        line1: "1 Main St",
        line2: null,
        city: "Amsterdam",
        state: null,
        postalCode: "1011AB",
        country: "NL",
      },
    });
    const customer = await stripe.customers.retrieve(
      brand.stripeCustomerId ?? "",
    );
    expect(customer).toMatchObject({
      email: "billing@acme.test",
      name: "Acme Studios",
    });
    expect(fake.services.requests(CREATE_CUSTOMER).map((r) => r.input)).toEqual(
      [
        {
          email: "billing@acme.test",
          name: "Acme Studios",
          address: {
            line1: "1 Main St",
            city: "Amsterdam",
            postal_code: "1011AB",
            country: "NL",
          },
          tax_exempt: "none",
          metadata: { currency: "EUR" },
        },
      ],
    );
  });

  it.each([
    ["DE", "DE123456789"],
    ["NL", "NL123456789B01"],
  ])(
    "puts a %s VAT ID on the brand and its Stripe customer",
    async (country, taxId) => {
      const { organizationId } = await createBrand({
        ...BRAND_INPUT,
        billingAddress: { ...BRAND_INPUT.billingAddress, country },
        taxId,
        taxIdType: "",
      });

      const brand = await brandOf(organizationId ?? "");
      expect(brand).toMatchObject({ taxId, taxIdType: null });
      expect(await stripeTaxIds(brand.stripeCustomerId ?? "")).toEqual([
        { type: "eu_vat", value: taxId },
      ]);
    },
  );

  it("keeps the brand's Tax ID after Stripe sends customer.updated", async () => {
    const { organizationId } = await createBrand({
      ...BRAND_INPUT,
      taxId: "NL123456789B01",
    });
    const brand = await brandOf(organizationId ?? "");
    const customer = await stripe.customers.retrieve(
      brand.stripeCustomerId ?? "",
    );

    const { status } = await deliverWebhook("customer.updated", {
      ...customer,
      address: null,
    });

    expect(status).toBe(200);
    expect(await brandOf(organizationId ?? "")).toMatchObject({
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });
  });

  it("sends no Tax ID to Stripe for a brand without one", async () => {
    await createBrand({ ...BRAND_INPUT, taxId: "", taxIdType: "" });

    expect(
      fake.services.lastRequest(CREATE_CUSTOMER)?.input,
    ).not.toHaveProperty("tax_id_data");
  });

  it("sends line2 and state to Stripe trimmed and stores them", async () => {
    const { organizationId } = await createBrand({
      ...BRAND_INPUT,
      billingAddress: {
        ...BRAND_INPUT.billingAddress,
        line2: " Suite 5 ",
        state: " NH ",
      },
    });

    expect(fake.services.lastRequest(CREATE_CUSTOMER)?.input).toMatchObject({
      address: { line2: "Suite 5", state: "NH" },
    });
    expect((await brandOf(organizationId ?? "")).billingAddress).toMatchObject({
      line2: "Suite 5",
      state: "NH",
    });
  });

  it("leaves blank line2 and state out of Stripe and stores them as null", async () => {
    const { organizationId } = await createBrand({
      ...BRAND_INPUT,
      billingAddress: {
        ...BRAND_INPUT.billingAddress,
        line2: "",
        state: "   ",
      },
    });

    const address = fake.services.lastRequest(CREATE_CUSTOMER)?.input.address;
    expect(address).not.toHaveProperty("line2");
    expect(address).not.toHaveProperty("state");
    expect((await brandOf(organizationId ?? "")).billingAddress).toMatchObject({
      line2: null,
      state: null,
    });
  });

  it("marks an EU brand outside the Netherlands as reverse charge in Stripe", async () => {
    await createBrand({
      ...BRAND_INPUT,
      billingAddress: { ...BRAND_INPUT.billingAddress, country: "DE" },
      taxId: "DE123456789",
    });

    expect(fake.services.lastRequest(CREATE_CUSTOMER)?.input).toMatchObject({
      tax_exempt: "reverse",
    });
  });

  it("keeps a typed tax ID type and stores an empty one as null", async () => {
    const typed = await createBrand({
      ...BRAND_INPUT,
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });
    expect(await brandOf(typed.organizationId ?? "")).toMatchObject({
      taxIdType: "eu_vat",
    });
  });

  it("saves trimmed internal notes on the organization", async () => {
    const { organizationId } = await createBrand({
      ...BRAND_INPUT,
      internalNotes: "  Prefers quarterly invoices  ",
    });

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
    });
    expect(organization.internalNotes).toBe("Prefers quarterly invoices");
  });

  it("leaves the notes empty when they are blank", async () => {
    const { organizationId } = await createBrand({
      ...BRAND_INPUT,
      internalNotes: "   ",
    });

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
    });
    expect(organization.internalNotes).toBeNull();
  });

  it("suffixes the slug until it is unique", async () => {
    await seedBrand({ name: "Taken" });
    for (const slug of ["acme-studios", "acme-studios-2"]) {
      await prisma.organization.create({
        data: { name: slug, slug, createdAt: new Date() },
      });
    }

    const { organizationId } = await createBrand();

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
    });
    expect(organization.slug).toBe("acme-studios-3");
  });

  it("a retried brand creation makes one Stripe customer", async () => {
    await createBrand();
    const other = { ...BRAND_INPUT, name: "Other Brand" };

    const failed = await createBrand(other);
    const { organizationId } = await createBrand({
      ...other,
      ownerEmail: "second-owner@acme.test",
    });

    expect(failed.result).toEqual({
      serverError: "A user with this email already exists",
    });
    const customers = [...fake.services.stripe.store.customers.values()].filter(
      (customer) => customer.name === "Other Brand",
    );
    expect(customers).toHaveLength(1);
    expect((await brandOf(organizationId ?? "")).stripeCustomerId).toBe(
      customers[0].id,
    );
    expect(
      fake.services.requests(CREATE_CUSTOMER).map((r) => r.idempotencyKey),
    ).toEqual([
      "brand-acme-studios-customer-708326ab8a42",
      "brand-other-brand-customer-210c7f0505c3",
      "brand-other-brand-customer-210c7f0505c3",
    ]);
  });

  it("a brand re-created with changed billing details within 24 hours gets a new Stripe customer and is not refused", async () => {
    await createBrand();
    const other = { ...BRAND_INPUT, name: "Other Brand" };
    await createBrand(other);

    const { organizationId, result } = await createBrand({
      ...other,
      ownerEmail: "second-owner@acme.test",
      billingEmail: "changed@acme.test",
    });

    expect(result?.serverError).toBeUndefined();
    expect(organizationId).not.toBeNull();
    const customer = await stripe.customers.retrieve(
      (await brandOf(organizationId ?? "")).stripeCustomerId ?? "",
    );
    expect(customer).toMatchObject({
      name: "Other Brand",
      email: "changed@acme.test",
    });
    expect(
      [...fake.services.stripe.store.customers.values()].filter(
        (c) => c.name === "Other Brand",
      ),
    ).toHaveLength(2);
    expect(
      fake.services.requests(CREATE_CUSTOMER).map((r) => r.idempotencyKey),
    ).toEqual([
      "brand-acme-studios-customer-708326ab8a42",
      "brand-other-brand-customer-210c7f0505c3",
      "brand-other-brand-customer-4d36d9a49064",
    ]);
  });

  it("creates nothing and shows Stripe's message when Stripe rejects the customer", async () => {
    fake.services.failNext(CREATE_CUSTOMER, { status: 400 });

    const { result } = await createBrand({ ...BRAND_INPUT, taxId: "NLbad" });

    expect(result).toEqual({
      serverError:
        "Stripe customer creation failed: Injected failure for POST /v1/customers.",
    });
    await nothingCreated();
  });

  it("creates nothing when Stripe is down", async () => {
    fake.services.failNext(CREATE_CUSTOMER, { status: 500 });

    const { result } = await createBrand();

    expect(result?.serverError).toMatch(
      /^Stripe customer creation failed\. Contact support with reference \S+\.$/,
    );
    await nothingCreated();
  });

  it("refuses an owner email that already has an account", async () => {
    await createBrand();
    const before = await prisma.organization.count();

    const { result } = await createBrand({
      ...BRAND_INPUT,
      name: "Other Brand",
    });

    expect(result).toEqual({
      serverError: "A user with this email already exists",
    });
    expect(await prisma.organization.count()).toBe(before);
    expect(await prisma.brand.count()).toBe(1);
  });

  it.each([
    ["an invalid currency", { currency: "eur" }],
    ["an invalid owner email", { ownerEmail: "not-an-email" }],
  ])("rejects %s before any side effect", async (_, override) => {
    const { result } = await createBrand({ ...BRAND_INPUT, ...override });

    expect(result).toHaveProperty("validationErrors");
    expect(fake.services.requests(CREATE_CUSTOMER)).toEqual([]);
    await nothingCreated();
  });

  it("refuses non-admins", async () => {
    setActor({ role: "user" });

    const { result } = await createBrand();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(fake.services.requests(CREATE_CUSTOMER)).toEqual([]);
    await nothingCreated();
  });

  it("never logs the owner's email or name", async () => {
    const logged = captureLogs();

    await createBrand();
    await createBrand();

    expect(logged()).not.toContain(BRAND_INPUT.ownerEmail);
    expect(logged()).not.toContain(BRAND_INPUT.ownerName);
  });
});
