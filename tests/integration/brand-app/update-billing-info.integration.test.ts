import { describe, expect, it } from "vitest";
import { brandUpdateBillingInfoAction } from "@/features/brand-app/actions/update-billing-info";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { brandOf, stripeTaxIds } from "../brands/scenario";
import { captureLogs } from "../logs";
import { signInAsMember } from "../members";
import { switchActiveOrganization } from "../session";
import { fake } from "../stripe";

const UPDATE_CUSTOMER = "POST /v1/customers/:id";
const CREATE_TAX_ID = "POST /v1/tax_ids";

const ADDRESS = {
  line1: "1 Main St",
  city: "Berlin",
  postalCode: "10115",
  country: "DE",
};

const INPUT = {
  billingEmail: "accounts@northwind.example.test",
  billingAddress: ADDRESS,
  taxId: "DE123456789",
  taxIdType: "eu_vat",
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
    billingEmail: "old@northwind.example.test",
    billingAddress: { ...ADDRESS, line2: null, state: null },
    taxId: "DE123456789",
    paymentTerms: 30,
  });
  await prisma.brand.update({
    where: { id: brand.brandId },
    data: { taxIdType: "eu_vat" },
  });
  return { ...brand, customerId };
}

describe("brandUpdateBillingInfoAction", () => {
  it("syncs the address, email and tax exemption to Stripe and saves the billing info", async () => {
    const brand = await germanBrand();
    await signInAsMember(brand.organizationId);

    const result = await brandUpdateBillingInfoAction({
      ...INPUT,
      billingAddress: { ...ADDRESS, line2: "  Suite 400 ", state: " BE " },
    });

    expect(result).toEqual({ data: { success: true } });
    expect(fake.services.requests(UPDATE_CUSTOMER)).toEqual([
      expect.objectContaining({
        path: `/v1/customers/${brand.customerId}`,
        idempotencyKey: expect.stringMatching(/^stripe-node-retry-/),
        input: {
          address: {
            line1: "1 Main St",
            line2: "Suite 400",
            city: "Berlin",
            state: "BE",
            postal_code: "10115",
            country: "DE",
          },
          tax_exempt: "reverse",
          email: "accounts@northwind.example.test",
        },
      }),
    ]);
    expect(await brandOf(brand.organizationId)).toMatchObject({
      billingEmail: "accounts@northwind.example.test",
      billingAddress: {
        line1: "1 Main St",
        line2: "Suite 400",
        city: "Berlin",
        state: "BE",
        postalCode: "10115",
        country: "DE",
      },
      taxId: "DE123456789",
      taxIdType: "eu_vat",
    });
  });

  it("lets a member who is not the owner save", async () => {
    const brand = await germanBrand();
    await signInAsMember(brand.organizationId, "member");

    const result = await brandUpdateBillingInfoAction(INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect((await brandOf(brand.organizationId)).billingEmail).toBe(
      "accounts@northwind.example.test",
    );
  });

  it("never changes the currency or payment terms, even when the input carries them", async () => {
    const brand = await germanBrand();
    await signInAsMember(brand.organizationId);

    const result = await brandUpdateBillingInfoAction({
      ...INPUT,
      currency: "USD",
      paymentTerms: 90,
    } as typeof INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(await brandOf(brand.organizationId)).toMatchObject({
      currency: "EUR",
      paymentTerms: 30,
    });
  });

  it("clears line2 and state in Stripe and stores them as null when emptied", async () => {
    const brand = await germanBrand();
    await signInAsMember(brand.organizationId);

    await brandUpdateBillingInfoAction({
      ...INPUT,
      billingAddress: { ...ADDRESS, line2: "", state: "   " },
    });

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
    await signInAsMember(brand.organizationId);

    await brandUpdateBillingInfoAction(INPUT);

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE123456789" },
    ]);
  });

  it("replaces the Stripe Tax ID when the Tax ID changes", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "eu_vat", value: "DE123456789" }],
    });
    await signInAsMember(brand.organizationId);

    await brandUpdateBillingInfoAction({ ...INPUT, taxId: "DE999999999" });

    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([
      { type: "eu_vat", value: "DE999999999" },
    ]);
    expect((await brandOf(brand.organizationId)).taxId).toBe("DE999999999");
  });

  it("removes the Tax ID outside the EU when it is emptied", async () => {
    const brand = await germanBrand({
      taxIds: [{ type: "eu_vat", value: "DE123456789" }],
    });
    await signInAsMember(brand.organizationId);

    const result = await brandUpdateBillingInfoAction({
      ...INPUT,
      billingAddress: { ...ADDRESS, country: "US" },
      taxId: "",
      taxIdType: "",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await stripeTaxIds(brand.customerId ?? "")).toEqual([]);
    expect(fake.services.requests(CREATE_TAX_ID)).toEqual([]);
    expect(await brandOf(brand.organizationId)).toMatchObject({
      taxId: null,
      taxIdType: null,
    });
  });

  it("saves a brand without a Stripe customer without calling Stripe", async () => {
    const brand = await germanBrand({ stripe: false });
    await signInAsMember(brand.organizationId);

    const result = await brandUpdateBillingInfoAction(INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(fake.services.requests()).toEqual([]);
    expect((await brandOf(brand.organizationId)).billingEmail).toBe(
      "accounts@northwind.example.test",
    );
  });

  it("changes nothing and logs the brand and customer when the Stripe sync fails", async () => {
    const brand = await germanBrand();
    const before = await brandOf(brand.organizationId);
    await signInAsMember(brand.organizationId);
    fake.services.failNext(UPDATE_CUSTOMER);
    const logged = captureLogs();

    const result = await brandUpdateBillingInfoAction(INPUT);

    expect(result?.serverError).toMatch(
      /^Stripe billing sync failed\. Contact support with reference \S+\.$/,
    );
    expect(await brandOf(brand.organizationId)).toEqual(before);
    expect(logged()).toContain(brand.organizationId);
    expect(logged()).toContain(brand.customerId ?? "missing");
  });

  it("rejects a blank Tax ID for an EU country and changes nothing", async () => {
    const brand = await germanBrand();
    const before = await brandOf(brand.organizationId);
    await signInAsMember(brand.organizationId);

    const result = await brandUpdateBillingInfoAction({
      ...INPUT,
      taxId: "   ",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(fake.services.requests()).toEqual([]);
    expect(await brandOf(brand.organizationId)).toEqual(before);
  });

  it("logs the save by organization without the billing details", async () => {
    const brand = await germanBrand();
    await signInAsMember(brand.organizationId);
    const logs = captureLogs();

    await brandUpdateBillingInfoAction(INPUT);

    const written = logs();
    expect(written).toContain("Brand updated billing details");
    expect(written).toContain(brand.organizationId);
    expect(written).not.toContain("accounts@northwind.example.test");
    expect(written).not.toContain("DE123456789");
  });

  it("the form refuses invalid addresses and the billing email, and removes duplicates", async () => {
    const brand = await germanBrand();
    const before = await brandOf(brand.organizationId);
    await signInAsMember(brand.organizationId);

    for (const invoiceRecipients of [
      ["not an email"],
      ["Accounts@Northwind.example.test"],
    ]) {
      const refused = await brandUpdateBillingInfoAction({
        ...INPUT,
        invoiceRecipients,
      });
      expect(refused).toHaveProperty("validationErrors.invoiceRecipients");
    }
    expect(await brandOf(brand.organizationId)).toEqual(before);
    expect(fake.services.requests()).toEqual([]);

    const saved = await brandUpdateBillingInfoAction({
      ...INPUT,
      invoiceRecipients: [
        "finance@northwind.example.test",
        "FINANCE@northwind.example.test ",
        "ceo@northwind.example.test",
      ],
    });

    expect(saved).toEqual({ data: { success: true } });
    expect((await brandOf(brand.organizationId)).invoiceRecipients).toEqual([
      "finance@northwind.example.test",
      "ceo@northwind.example.test",
    ]);
  });

  it("a brand user edits only their own brand's recipients", async () => {
    const target = await germanBrand();
    const bystander = await germanBrand();
    await prisma.brand.update({
      where: { id: bystander.brandId },
      data: { invoiceRecipients: ["keep@bystander.example.test"] },
    });
    const before = await brandOf(bystander.organizationId);
    await signInAsMember(target.organizationId, "member");

    const result = await brandUpdateBillingInfoAction({
      ...INPUT,
      organizationId: bystander.organizationId,
      invoiceRecipients: ["finance@northwind.example.test"],
    } as typeof INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect((await brandOf(target.organizationId)).invoiceRecipients).toEqual([
      "finance@northwind.example.test",
    ]);
    expect(await brandOf(bystander.organizationId)).toEqual(before);
  });

  describe("invariant: a brand member changes only their own brand", () => {
    it("saves to the member's brand and leaves another brand and its Stripe customer alone", async () => {
      const target = await germanBrand();
      const bystander = await germanBrand();
      const before = await brandOf(bystander.organizationId);
      await signInAsMember(target.organizationId);

      const result = await brandUpdateBillingInfoAction(INPUT);

      expect(result).toEqual({ data: { success: true } });
      expect((await brandOf(target.organizationId)).billingEmail).toBe(
        "accounts@northwind.example.test",
      );
      expect(await brandOf(bystander.organizationId)).toEqual(before);
      const paths = fake.services.requests().map((request) => request.path);
      expect(paths.length).toBeGreaterThan(0);
      expect(
        paths.filter((path) => path.includes(bystander.customerId ?? "")),
      ).toEqual([]);
    });

    it("saves to the brand that is active in the session of a member of two brands", async () => {
      const first = await germanBrand();
      const second = await germanBrand();
      const member = await signInAsMember(first.organizationId);
      await prisma.member.create({
        data: {
          organizationId: second.organizationId,
          userId: member.userId,
          role: "owner",
          createdAt: new Date(),
        },
      });
      const firstBefore = await brandOf(first.organizationId);

      await switchActiveOrganization(second.organizationId);
      const result = await brandUpdateBillingInfoAction(INPUT);

      expect(result).toEqual({ data: { success: true } });
      expect((await brandOf(second.organizationId)).billingEmail).toBe(
        "accounts@northwind.example.test",
      );
      expect(await brandOf(first.organizationId)).toEqual(firstBefore);
      expect(
        fake.services.requests(UPDATE_CUSTOMER).map((request) => request.path),
      ).toEqual([`/v1/customers/${second.customerId}`]);
    });

    it("refuses a member removed from the brand that is still active in the session", async () => {
      const first = await germanBrand();
      const second = await germanBrand();
      const member = await signInAsMember(first.organizationId);
      await prisma.member.create({
        data: {
          organizationId: second.organizationId,
          userId: member.userId,
          role: "owner",
          createdAt: new Date(),
        },
      });
      await switchActiveOrganization(second.organizationId);
      await prisma.member.deleteMany({
        where: { organizationId: second.organizationId, userId: member.userId },
      });
      const firstBefore = await brandOf(first.organizationId);
      const secondBefore = await brandOf(second.organizationId);

      const result = await brandUpdateBillingInfoAction(INPUT);

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(fake.services.requests()).toEqual([]);
      expect(await brandOf(first.organizationId)).toEqual(firstBefore);
      expect(await brandOf(second.organizationId)).toEqual(secondBefore);
    });

    it.each([
      ["a signed-out visitor", () => setActor({ signedIn: false })],
      ["an admin", () => setActor({ role: "admin" })],
      ["a user without an organization", () => setActor({ role: "user" })],
      [
        "a member of a creator",
        async () => {
          const creator = await seedCreator();
          await signInAsMember(creator.organizationId);
        },
      ],
    ])("refuses %s", async (_, signIn) => {
      const brand = await germanBrand();
      const before = await brandOf(brand.organizationId);
      await signIn();

      const result = await brandUpdateBillingInfoAction(INPUT);

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(fake.services.requests()).toEqual([]);
      expect(await brandOf(brand.organizationId)).toEqual(before);
    });
  });
});
