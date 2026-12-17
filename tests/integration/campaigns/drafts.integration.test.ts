import { describe, expect, it } from "vitest";
import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { stripe } from "@/lib/stripe";
import { major } from "@/test/helpers";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreatorWithVerifiedConnect } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaign,
  campaignRows,
  draftCampaign,
  latestInvoice,
  redirectedCampaignId,
  stripeInvoices,
} from "./scenario";

describe("creating a draft", () => {
  it("creates a Stripe draft invoice for the line items and platform fee", async () => {
    const draft = await draftCampaign({
      amounts: [300, 200],
      platformFeeAmount: 50,
    });

    expect(await campaignRows(draft.campaignId)).toMatchObject({
      status: "draft",
      currency: "EUR",
      platformFeeAmount: 5_000,
      lineItems: [
        expect.objectContaining({
          amount: 30_000,
          deliverable: expect.anything(),
        }),
        expect.objectContaining({
          amount: 20_000,
          deliverable: expect.anything(),
        }),
      ],
    });
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({ status: "draft" }),
    ]);
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmountDue: 55_000,
      stripeInvoiceDescription: "Spring launch",
    });
  });

  it("creates and activates in one step", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);

    const campaignId = await redirectedCampaignId(
      adminCreateCampaignAction({
        brandId: brand.brandId,
        name: "Straight to active",
        status: "active",
        lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
      }),
    );

    expect((await campaign(campaignId)).status).toBe("active");
    expect(stripeInvoices(customerId)).toEqual([
      expect.objectContaining({ status: "open" }),
    ]);
  });

  it("refuses a brand with no Stripe customer and writes nothing", async () => {
    const brand = await seedBrand();
    const creator = await seedCreatorWithVerifiedConnect(fake.client);

    const result = await adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "No customer",
      lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
    });

    expect(result?.serverError).toBe(BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
    expect(await prisma.campaign.count()).toBe(0);
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([]);
  });
});

function invoiceItemsOf(stripeInvoiceId: string) {
  return [...fake.services.stripe.store.invoiceItems.values()].filter(
    (item) => item.invoice === stripeInvoiceId,
  );
}

describe("editing a draft", () => {
  it("syncs the Stripe draft before it saves an invoice change", async () => {
    const draft = await draftCampaign({ amounts: [300] });
    const [lineItem] = (await campaignRows(draft.campaignId)).lineItems;

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        name: "Summer launch",
        referenceId: "PO-77",
        lineItems: [
          {
            id: lineItem.id,
            amount: major(450),
            creatorId: draft.creator.creatorId,
          },
        ],
      },
    });

    expect(result?.serverError).toBeUndefined();
    const [stripeDraft] = stripeInvoices(draft.customerId);
    expect(stripeDraft).toMatchObject({
      status: "draft",
      custom_fields: [{ name: "Reference Number", value: "PO-77" }],
    });
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      stripeInvoiceId: stripeDraft.id,
      stripeInvoiceAmountDue: 45_000,
      stripeInvoiceDescription: "Summer launch",
    });
    expect(await campaignRows(draft.campaignId)).toMatchObject({
      name: "Summer launch",
      referenceId: "PO-77",
      lineItems: [expect.objectContaining({ id: lineItem.id, amount: 45_000 })],
    });
  });

  it("saves a brief-only edit without calling Stripe", async () => {
    const draft = await draftCampaign();

    await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: { brief: "## Show the product", name: "Spring launch" },
    });

    expect(fake.services.requests()).toEqual([]);
    expect((await campaign(draft.campaignId)).brief).toBe(
      "## Show the product",
    );
  });

  it("moves the draft invoice to the new brand when the brand changes", async () => {
    const draft = await draftCampaign();
    const [oldDraft] = stripeInvoices(draft.customerId);
    const newCustomer = await fake.client.seedCustomer();
    const newBrand = await seedBrand({
      currency: "USD",
      stripeCustomerId: newCustomer,
    });

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: newBrand.brandId,
      data: {},
    });

    expect(result?.serverError).toBeUndefined();
    expect(await fake.client.getInvoice(oldDraft.id)).toBeNull();
    expect(stripeInvoices(newCustomer)).toEqual([
      expect.objectContaining({ status: "draft", currency: "usd" }),
    ]);
    expect(await campaign(draft.campaignId)).toMatchObject({
      brandId: newBrand.brandId,
      currency: "USD",
    });
    expect(
      await prisma.invoice.findMany({
        where: { campaignId: draft.campaignId },
        select: { stripeInvoiceId: true, brandId: true },
      }),
    ).toEqual([
      {
        stripeInvoiceId: stripeInvoices(newCustomer)[0].id,
        brandId: newBrand.brandId,
      },
    ]);
  });

  it("a retried or concurrent draft sync leaves exactly one invoice item", async () => {
    const draft = await draftCampaign({ amounts: [300] });
    const [lineItem] = (await campaignRows(draft.campaignId)).lineItems;
    const [stripeDraft] = stripeInvoices(draft.customerId);
    const save = (amount: number) =>
      adminUpdateCampaignAction({
        id: draft.campaignId,
        brandId: draft.brand.brandId,
        data: {
          lineItems: [
            {
              id: lineItem.id,
              amount: major(amount),
              creatorId: draft.creator.creatorId,
            },
          ],
        },
      });
    const amounts = () =>
      invoiceItemsOf(stripeDraft.id).map((item) => item.amount);

    fake.services.failNext(STRIPE_ROUTES.updateInvoice, { status: 500 });
    expect((await save(450))?.serverError).toBeDefined();
    expect((await save(450))?.serverError).toBeUndefined();
    expect(amounts()).toEqual([45_000]);

    const [item] = invoiceItemsOf(stripeDraft.id);
    await stripe.invoiceItems.del(item.id);
    fake.services.failNext(STRIPE_ROUTES.updateInvoice, { status: 500 });
    expect((await save(500))?.serverError).toBeDefined();
    expect((await save(500))?.serverError).toBeUndefined();
    expect(amounts()).toEqual([50_000]);

    const held = fake.services.holdNext(STRIPE_ROUTES.getInvoice);
    const first = save(600);
    await held.arrived;
    const second = await save(700);
    held.release();

    expect((await first)?.serverError).toBeUndefined();
    expect(second?.serverError).toBeDefined();
    expect(amounts()).toEqual([60_000]);
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      stripeInvoiceId: stripeDraft.id,
      stripeInvoiceAmountDue: 60_000,
    });
  });

  it("a draft deleted and created again within 24 hours gets a new live invoice id", async () => {
    const draft = await draftCampaign();
    const [firstDraft] = stripeInvoices(draft.customerId);
    const otherBrand = await seedBrand({
      stripeCustomerId: await fake.client.seedCustomer(),
    });
    const moveTo = (brandId: string) =>
      adminUpdateCampaignAction({ id: draft.campaignId, brandId, data: {} });

    expect((await moveTo(otherBrand.brandId))?.serverError).toBeUndefined();
    expect((await moveTo(draft.brand.brandId))?.serverError).toBeUndefined();

    const live = await latestInvoice(draft.campaignId);
    expect(await fake.client.getInvoice(firstDraft.id)).toBeNull();
    expect(live.stripeInvoiceId).not.toBe(firstDraft.id);
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({ id: live.stripeInvoiceId, status: "draft" }),
    ]);
    expect(invoiceItemsOf(live.stripeInvoiceId)).toHaveLength(1);
    expect(
      fake.services
        .requests(STRIPE_ROUTES.createInvoice)
        .map((r) => r.idempotencyKey ?? ""),
    ).not.toContainEqual(expect.stringMatching(/^(campaign|invoice)-/));
  });

  it("refuses to move a draft onto a brand with no Stripe customer", async () => {
    const draft = await draftCampaign();
    const before = await campaignRows(draft.campaignId);
    const newBrand = await seedBrand();

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: newBrand.brandId,
      data: {},
    });

    expect(result?.serverError).toBe(BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
    expect(fake.services.requests()).toEqual([]);
    expect(await campaignRows(draft.campaignId)).toEqual(before);
  });

  it("refuses a line item of another campaign before it writes", async () => {
    const draft = await draftCampaign();
    const other = await draftCampaign();
    const [foreign] = (await campaignRows(other.campaignId)).lineItems;
    const before = await campaignRows(other.campaignId);

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        lineItems: [
          {
            id: foreign.id,
            amount: major(1),
            creatorId: draft.creator.creatorId,
          },
        ],
      },
    });

    expect(result?.serverError).toBe(
      "A line item does not belong to this campaign.",
    );
    expect(await campaignRows(other.campaignId)).toEqual(before);
  });

  it("refuses an unknown campaign", async () => {
    const brand = await seedBrand();

    expect(
      await adminUpdateCampaignAction({
        id: "6b0000000000000000000000",
        brandId: brand.brandId,
        data: { name: "Ghost" },
      }),
    ).toEqual({ serverError: "Campaign not found" });
  });
});

describe("editing an active campaign", () => {
  it("locks the billed fields", async () => {
    const active = await activeCampaign();
    const before = await campaignRows(active.campaignId);

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data: { platformFeeAmount: major(10) },
    });

    expect(result?.serverError).toBe(
      "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.",
    );
    expect(await campaignRows(active.campaignId)).toEqual(before);
  });

  it("locks the brand", async () => {
    const active = await activeCampaign();
    const other = await seedBrand({
      stripeCustomerId: await fake.client.seedCustomer(),
    });

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: other.brandId,
      data: {},
    });

    expect(result?.serverError).toBe(
      "Brand can only be changed while the campaign is a draft.",
    );
    expect((await campaign(active.campaignId)).brandId).toBe(
      active.brand.brandId,
    );
  });

  it("still saves the name without calling Stripe", async () => {
    const active = await activeCampaign();

    const result = await adminUpdateCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
      data: { name: "Renamed after billing" },
    });

    expect(result?.serverError).toBeUndefined();
    expect(fake.services.requests()).toEqual([]);
    expect((await campaign(active.campaignId)).name).toBe(
      "Renamed after billing",
    );
  });
});

describe("deleting a draft", () => {
  it("deletes the Stripe draft, its invoice row and the campaign", async () => {
    const draft = await draftCampaign();
    const [stripeDraft] = stripeInvoices(draft.customerId);

    const result = await adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
    });

    expect(result?.data?.id).toBe(draft.campaignId);
    expect(await fake.client.getInvoice(stripeDraft.id)).toBeNull();
    expect(await prisma.campaign.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
    expect(await prisma.campaignLineItem.count()).toBe(0);
    expect(await prisma.deliverable.count()).toBe(0);
  });

  it("refuses an active campaign", async () => {
    const active = await activeCampaign();

    const result = await adminDeleteCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
    });

    expect(result?.serverError).toBe(
      "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
    );
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses a draft that still holds a payout from an earlier activation", async () => {
    const active = await activeCampaign();
    const [payout] = await prisma.payout.findMany({
      where: { campaignId: active.campaignId },
    });
    await prisma.payout.update({
      where: { id: payout.id },
      data: { transferAttemptedAt: new Date() },
    });
    await prisma.campaign.update({
      where: { id: active.campaignId },
      data: { status: "draft" },
    });

    const result = await adminDeleteCampaignAction({
      id: active.campaignId,
      brandId: active.brand.brandId,
    });

    expect(result?.serverError).toBe(
      "This campaign has 1 payout and cannot be deleted.",
    );
    expect(await prisma.campaign.count()).toBe(1);
  });

  it("a delete that meets an activation in flight is refused and changes nothing in Stripe or the database", async () => {
    const draft = await draftCampaign();
    const held = fake.services.holdNext(STRIPE_ROUTES.finalizeInvoice);

    const activating = activate(draft.campaignId);
    await held.arrived;
    const requestsBefore = fake.services.requests().length;
    const deleted = await adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
    });
    const requestsDuringDelete =
      fake.services.requests().length - requestsBefore;
    held.release();
    const activated = await activating;

    expect(deleted?.serverError).toBe(
      "This campaign is being activated. Try again in a moment.",
    );
    expect(requestsDuringDelete).toBe(0);
    expect(activated?.data?.status).toBe("active");
    expect((await campaign(draft.campaignId)).status).toBe("active");
    expect(await latestInvoice(draft.campaignId)).toMatchObject({
      stripeInvoiceStatus: "open",
    });
    expect(
      stripeInvoices(draft.customerId).map((invoice) => invoice.status),
    ).toEqual(["open"]);
  });

  it("an activation that meets a delete in flight finalizes nothing", async () => {
    const draft = await draftCampaign();
    const held = fake.services.holdNext(STRIPE_ROUTES.deleteInvoice);

    const deleting = adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
    });
    await held.arrived;
    const activated = await activate(draft.campaignId);
    held.release();
    const deleted = await deleting;

    expect(activated?.serverError).toBe(
      "This campaign is being saved. Try again in a moment.",
    );
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([]);
    expect(fake.services.requests(STRIPE_ROUTES.sendInvoice)).toEqual([]);
    expect(deleted?.data?.id).toBe(draft.campaignId);
    expect(await prisma.campaign.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
    expect(
      stripeInvoices(draft.customerId).filter(
        (invoice) => invoice.status !== "draft",
      ),
    ).toEqual([]);
  });

  it("a delete that fails in Stripe releases its claim, so the next activation goes through", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.deleteInvoice, { status: 500 });

    const failed = await adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
    });

    expect(failed?.serverError).toBeDefined();
    expect((await activate(draft.campaignId))?.data?.status).toBe("active");
  });

  it("refuses a campaign of another brand", async () => {
    const draft = await draftCampaign();
    const other = await seedBrand();

    const result = await adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: other.brandId,
    });

    expect(result?.serverError).toBe("Campaign not found");
    expect(await prisma.campaign.count()).toBe(1);
  });
});
