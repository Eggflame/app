import { describe, expect, it, vi } from "vitest";
import { MISSING_EU_VAT_ID_MESSAGE } from "@/features/brands/vat-treatment";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions/admin-campaign";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activate,
  campaign,
  campaignRows,
  draftCampaign,
  latestInvoice,
  payouts,
  stripeInvoices,
  stripeWrites,
} from "./scenario";

const DAY_MS = 24 * 60 * 60 * 1000;
const BERLIN = {
  line1: "Hauptstr. 1",
  line2: null,
  city: "Berlin",
  state: null,
  postalCode: "10115",
  country: "DE",
};

describe("activating a draft campaign", () => {
  it("finalizes and sends the draft invoice it already has, seeds one payout per line item and flips to active", async () => {
    const draft = await draftCampaign({
      amounts: [300, 200],
      brand: { paymentTerms: 14 },
    });
    const [stripeDraft] = stripeInvoices(draft.customerId);
    const invoiceRow = await latestInvoice(draft.campaignId);

    const result = await activate(draft.campaignId);

    expect(result?.data).toMatchObject({
      id: draft.campaignId,
      status: "active",
      activationStartedAt: null,
    });
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({
        id: stripeDraft.id,
        status: "open",
        sent_at: expect.any(Number),
      }),
    ]);
    expect(
      fake.services
        .requests()
        .filter(
          (r) => r.route.includes("/finalize") || r.route.includes("/send"),
        )
        .map((r) => r.idempotencyKey),
    ).toEqual([
      expect.stringMatching(
        new RegExp(`^invoice-${invoiceRow.id}-finalize-\\d{13}-finalize$`),
      ),
      expect.stringMatching(
        new RegExp(`^invoice-${invoiceRow.id}-finalize-\\d{13}-send$`),
      ),
    ]);
    const dueDate = (await latestInvoice(draft.campaignId))
      .stripeInvoiceDueDate;
    expect(dueDate?.getTime()).toBeGreaterThan(Date.now() + 13 * DAY_MS);
    expect(dueDate?.getTime()).toBeLessThan(Date.now() + 15 * DAY_MS);
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      id: invoiceRow.id,
      stripeInvoiceId: stripeDraft.id,
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 50_000,
    });
    const rows = await campaignRows(draft.campaignId);
    expect(rows.activatedAt).toBeInstanceOf(Date);
    expect(
      rows.payouts.map((p) => [p.lineItemId, p.currency, p.stripeTransferId]),
    ).toEqual(
      expect.arrayContaining(
        rows.lineItems.map((item) => [item.id, "EUR", null]),
      ),
    );
    expect(rows.payouts).toHaveLength(rows.lineItems.length);
  });

  it("re-reads the line items right before seeding payouts", async () => {
    const draft = await draftCampaign({ amounts: [300] });
    const held = fake.services.holdNext(STRIPE_ROUTES.sendInvoice);

    const activating = activate(draft.campaignId);
    await held.arrived;
    const [lineItem] = (await campaignRows(draft.campaignId)).lineItems;
    const added = await prisma.campaignLineItem.create({
      data: {
        campaignId: draft.campaignId,
        creatorId: lineItem.creatorId,
        description: "Late",
        amount: 100,
      },
    });
    held.release();
    await activating;

    expect(
      (await payouts(draft.campaignId)).map((p) => p.lineItemId).sort(),
    ).toEqual([lineItem.id, added.id].sort());
  });

  it("creates the deliverables a legacy line item is missing", async () => {
    const draft = await draftCampaign({ amounts: [300] });
    await prisma.deliverable.deleteMany({});

    await activate(draft.campaignId);

    const [lineItem] = (await campaignRows(draft.campaignId)).lineItems;
    expect(lineItem.deliverable).toMatchObject({ status: "pending" });
  });

  it("creates the invoice of a legacy draft that has none, then finalizes it", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const { creatorId } = await seedCreator({
      stripeAccountId: await fake.client.seedConnectAccount({ verified: true }),
      stripeVerified: true,
    });
    const legacy = await seedCampaign(brand.brandId, [
      { creatorId, amountCents: 12_000 },
    ]);

    const result = await activate(legacy.campaignId);

    expect(result?.data?.status).toBe("active");
    expect(stripeInvoices(customerId)).toEqual([
      expect.objectContaining({ status: "open" }),
    ]);
    expect(await latestInvoice(legacy.campaignId)).toMatchObject({
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 12_000,
    });
  });

  it("finalizes a reverse charge brand that has an EU VAT ID", async () => {
    const draft = await draftCampaign({
      brand: { billingAddress: BERLIN, taxId: "DE123456789" },
    });

    expect((await activate(draft.campaignId))?.data?.status).toBe("active");
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({
        status: "open",
        default_tax_rates: [],
        footer: expect.stringContaining("Customer VAT ID: DE123456789"),
      }),
    ]);
  });
});

describe("activation refuses what the admin must fix first", () => {
  async function expectUntouched(
    campaignId: string,
    run: () => Promise<unknown>,
    serverError: string | RegExp,
  ) {
    const before = await campaignRows(campaignId);

    const result = (await run()) as { serverError?: string };

    expect(result?.serverError).toEqual(
      typeof serverError === "string"
        ? serverError
        : expect.stringMatching(serverError),
    );
    expect(stripeWrites()).toEqual([]);
    expect(await campaignRows(campaignId)).toEqual({
      ...before,
      updatedAt: expect.any(Date),
    });
  }

  it("refuses a fee-only draft with no creator line item", async () => {
    const draft = await draftCampaign({ amounts: [], platformFeeAmount: 100 });

    await expectUntouched(
      draft.campaignId,
      () => activate(draft.campaignId),
      "Add at least one creator line item to activate",
    );
  });

  it("refuses a draft whose brand has no Stripe customer", async () => {
    const brand = await seedBrand();
    const { creatorId } = await seedCreator();
    const legacy = await seedCampaign(brand.brandId, [{ creatorId }]);

    await expectUntouched(
      legacy.campaignId,
      () => activate(legacy.campaignId),
      "Brand does not have a Stripe customer set up",
    );
  });

  it("refuses a creator with no Stripe account", async () => {
    const draft = await draftCampaign({ creator: { name: "No Connect" } });
    await prisma.creator.update({
      where: { id: draft.creator.creatorId },
      data: { stripeAccountId: null },
    });

    await expectUntouched(
      draft.campaignId,
      () => activate(draft.campaignId),
      'Creator "No Connect" does not have a Stripe account',
    );
  });

  it("refuses a creator Stripe has not verified, and releases its claim", async () => {
    const draft = await draftCampaign({ creator: { name: "Half Done" } });
    await fake.client.setAccountVerified(draft.creator.stripeAccountId, false);

    await expectUntouched(
      draft.campaignId,
      () => activate(draft.campaignId),
      'Creator "Half Done" is not fully verified on Stripe',
    );
    expect((await campaign(draft.campaignId)).activationStartedAt).toBeNull();
  });

  it("refuses a reverse charge brand without an EU VAT ID", async () => {
    const draft = await draftCampaign({ brand: { billingAddress: BERLIN } });

    const result = await activate(draft.campaignId);

    expect(result?.serverError).toBe(MISSING_EU_VAT_ID_MESSAGE);
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([]);
    expect(await campaign(draft.campaignId)).toMatchObject({
      status: "draft",
      activationStartedAt: null,
    });
  });

  it.each(["active", "completed", "cancelled"] as const)(
    "refuses a campaign that is %s",
    async (status) => {
      const draft = await draftCampaign();
      await prisma.campaign.update({
        where: { id: draft.campaignId },
        data: { status },
      });

      await expectUntouched(
        draft.campaignId,
        () => activate(draft.campaignId),
        `Cannot transition campaign from "${status}" to "active"`,
      );
    },
  );

  it("refuses a campaign that does not exist", async () => {
    expect(await activate("6b0000000000000000000000")).toEqual({
      serverError: "Campaign not found",
    });
  });
});

describe("the activation claim", () => {
  it("refuses while another activation holds a fresh claim", async () => {
    const draft = await draftCampaign();
    const claimedAt = new Date(Date.now() - 60_000);
    await prisma.campaign.update({
      where: { id: draft.campaignId },
      data: { activationStartedAt: claimedAt },
    });

    const result = await activate(draft.campaignId);

    expect(result?.serverError).toBe("Activation is already running");
    expect(fake.services.requests()).toEqual([]);
    expect(await campaign(draft.campaignId)).toMatchObject({
      status: "draft",
      activationStartedAt: claimedAt,
    });
  });

  it("takes over a claim older than ten minutes", async () => {
    const draft = await draftCampaign();
    await prisma.campaign.update({
      where: { id: draft.campaignId },
      data: { activationStartedAt: new Date(Date.now() - 11 * 60_000) },
    });

    const result = await activate(draft.campaignId);

    expect(result?.data).toMatchObject({
      status: "active",
      activationStartedAt: null,
    });
  });

  it("refuses a draft save while the activation runs, before any Stripe call", async () => {
    const draft = await draftCampaign();
    const held = fake.services.holdNext(STRIPE_ROUTES.finalizeInvoice);

    const activating = activate(draft.campaignId);
    await held.arrived;
    const requestsBefore = fake.services.requests().length;
    const saved = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: { name: "Renamed while activating" },
    });
    const requestsDuringSave = fake.services.requests().length - requestsBefore;
    held.release();
    await activating;

    expect(saved?.serverError).toBe(
      "This campaign is being activated. Try again in a moment.",
    );
    expect(requestsDuringSave).toBe(0);
    expect((await campaign(draft.campaignId)).name).toBe("Spring launch");
  });

  it("releases a save's lock when Stripe fails the save, so the next save and the activation go through", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.getInvoice, { status: 400 });

    const failed = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: { name: "Renamed when Stripe fails" },
    });
    const saved = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: { name: "Renamed after Stripe recovers" },
    });

    expect(failed?.serverError).toBeDefined();
    expect(saved?.data?.name).toBe("Renamed after Stripe recovers");
    expect((await activate(draft.campaignId))?.data?.status).toBe("active");
  });

  it("releases a refused save's lock, so the activation goes through", async () => {
    const draft = await draftCampaign();

    const refused = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: "000000000000000000000000",
      data: { name: "Moved to a brand that does not exist" },
    });

    expect(refused?.serverError).toBe("Brand not found");
    expect((await activate(draft.campaignId))?.data?.status).toBe("active");
  });

  it("releases its claim when Stripe fails, so the retry activates", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 500 });

    const failed = await activate(draft.campaignId);

    expect(failed?.serverError).toBeDefined();
    expect((await campaign(draft.campaignId)).activationStartedAt).toBeNull();
    expect((await activate(draft.campaignId))?.data?.status).toBe("active");
  });

  it("a retried campaign activation finalizes and sends the invoice once, with the exact keys", async () => {
    const draft = await draftCampaign();
    const invoiceRow = await latestInvoice(draft.campaignId);
    const firstTry = new Date("2026-12-17T10:00:00.000Z");
    const secondTry = new Date("2026-12-17T10:05:00.000Z");
    const keyOf = (at: Date) =>
      `invoice-${invoiceRow.id}-finalize-${at.getTime()}`;
    fake.services.clearTraffic();

    vi.useFakeTimers({ toFake: ["Date"] });
    let results: (string | undefined)[];
    try {
      vi.setSystemTime(firstTry);
      fake.services.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 500 });
      const failed = await activate(draft.campaignId);
      vi.setSystemTime(secondTry);
      const retried = await activate(draft.campaignId);
      const repeated = await activate(draft.campaignId);
      results = [
        failed?.serverError === undefined ? "ok" : "failed",
        retried?.data?.status,
        repeated?.serverError === undefined ? "ok" : "refused",
      ];
    } finally {
      vi.useRealTimers();
    }

    expect(results).toEqual(["failed", "active", "refused"]);
    expect(
      fake.services
        .requests()
        .filter((r) =>
          r.idempotencyKey?.startsWith(`invoice-${invoiceRow.id}-`),
        )
        .map((r) => [r.route, r.idempotencyKey, r.injectedFailure]),
    ).toEqual([
      [STRIPE_ROUTES.updateInvoice, `${keyOf(firstTry)}-due-date`, false],
      [STRIPE_ROUTES.finalizeInvoice, `${keyOf(firstTry)}-finalize`, true],
      [STRIPE_ROUTES.updateInvoice, `${keyOf(secondTry)}-due-date`, false],
      [STRIPE_ROUTES.finalizeInvoice, `${keyOf(secondTry)}-finalize`, false],
      [STRIPE_ROUTES.sendInvoice, `${keyOf(secondTry)}-send`, false],
    ]);
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({
        id: invoiceRow.stripeInvoiceId,
        status: "open",
        sent_at: expect.any(Number),
      }),
    ]);
  });

  it("a retried activation after Stripe finalized the invoice finalizes and sends nothing again", async () => {
    const draft = await draftCampaign();
    const invoiceRow = await latestInvoice(draft.campaignId);
    fake.services.failNext(STRIPE_ROUTES.sendInvoice, { status: 500 });
    expect((await activate(draft.campaignId))?.serverError).toBeDefined();
    fake.services.clearTraffic();

    const retried = await activate(draft.campaignId);

    expect(retried?.serverError).toBe(
      "The brand invoice in Stripe is no longer a draft (status: open). Void it in Stripe or create a new draft before activating.",
    );
    expect(
      fake.services
        .requests()
        .filter(
          (r) =>
            r.route === STRIPE_ROUTES.finalizeInvoice ||
            r.route === STRIPE_ROUTES.sendInvoice,
        ),
    ).toEqual([]);
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({
        id: invoiceRow.stripeInvoiceId,
        status: "open",
        sent_at: null,
      }),
    ]);
  });
});
