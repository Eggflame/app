import { describe, expect, it } from "vitest";
import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { adminDuplicateCampaignAction } from "@/features/campaigns/actions/admin-duplicate-campaign";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { major } from "@/test/helpers";
import { STRIPE_ROUTES } from "../../fakes";
import type { RouteKey } from "../../fakes/routes";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreatorWithVerifiedConnect } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaign,
  campaignRows,
  cancel,
  draftCampaign,
  latestInvoice,
  payableStripeInvoices,
  payouts,
  redirectedCampaignId,
  stripeInvoices,
  stripeWrites,
} from "./scenario";

/** An active campaign whose payout went out before the brand paid, and whose invoice was then voided in Stripe. */
async function campaignWithDeadInvoice() {
  const active = await activeCampaign();
  const [payout] = await payouts(active.campaignId);
  await prisma.deliverable.updateMany({
    where: { lineItemId: payout.lineItemId ?? "" },
    data: { status: "approved" },
  });
  const released = await adminReleaseSinglePayoutAction({
    payoutId: payout.id,
    allowUnpaidInvoice: true,
  });
  expect(released).toMatchObject({
    data: { transferId: expect.any(String) },
  });
  await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
  fake.services.clearTraffic();
  return active;
}

describe("invariant: a campaign gets one brand invoice", () => {
  it("activation bills the draft invoice the campaign was created with", async () => {
    const draft = await draftCampaign({ amounts: [300, 200] });

    await activate(draft.campaignId);

    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({ status: "open" }),
    ]);
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([]);
    expect(
      await prisma.invoice.count({ where: { campaignId: draft.campaignId } }),
    ).toBe(1);
  });

  it("two activations at once finalize one invoice and seed one payout per line item", async () => {
    const draft = await draftCampaign({ amounts: [300, 200] });

    const results = await Promise.all([
      activate(draft.campaignId),
      activate(draft.campaignId),
    ]);

    expect(results.filter((r) => r?.data?.status === "active")).toHaveLength(1);
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toHaveLength(
      1,
    );
    expect(payableStripeInvoices(draft.customerId)).toHaveLength(1);
    expect(await payouts(draft.campaignId)).toHaveLength(2);
  });

  it("a retry after a failed finalize finalizes the same invoice", async () => {
    const draft = await draftCampaign();
    const [stripeDraft] = stripeInvoices(draft.customerId);
    fake.services.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 500 });

    await activate(draft.campaignId);
    const retried = await activate(draft.campaignId);

    expect(retried?.data?.status).toBe("active");
    expect(stripeInvoices(draft.customerId)).toEqual([
      expect.objectContaining({ id: stripeDraft.id, status: "open" }),
    ]);
  });

  it.each(["open", "paid"] as const)(
    "refuses to activate when the invoice is already %s in Stripe, and bills nothing new",
    async (status) => {
      const draft = await draftCampaign();
      const [stripeDraft] = stripeInvoices(draft.customerId);
      await stripe.invoices.finalizeInvoice(stripeDraft.id);
      if (status === "paid") await fake.client.payInvoice(stripeDraft.id);
      fake.services.clearTraffic();

      const result = await activate(draft.campaignId);

      expect(result?.serverError).toBe(
        `The brand invoice in Stripe is no longer a draft (status: ${status}). Void it in Stripe or create a new draft before activating.`,
      );
      expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([]);
      expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([]);
      expect(stripeInvoices(draft.customerId)).toHaveLength(1);
      expect(await campaign(draft.campaignId)).toMatchObject({
        status: "draft",
        activationStartedAt: null,
      });
      expect(await payouts(draft.campaignId)).toEqual([]);
    },
  );

  it("voiding and re-activating leaves the voided invoice dead and one payable invoice", async () => {
    const active = await activeCampaign();

    await adminVoidInvoiceAction({ invoiceId: active.invoice.id });
    const again = await activate(active.campaignId);

    expect(again?.data?.status).toBe("active");
    const invoices = stripeInvoices(active.customerId);
    expect(invoices.map((i) => i.status).sort()).toEqual(["open", "void"]);
    expect(payableStripeInvoices(active.customerId)).toHaveLength(1);
    expect(
      await prisma.invoice.findMany({
        where: { campaignId: active.campaignId },
        select: { id: true, stripeInvoiceStatus: true },
      }),
    ).toEqual(
      expect.arrayContaining([
        { id: active.invoice.id, stripeInvoiceStatus: "void" },
        { id: expect.any(String), stripeInvoiceStatus: "open" },
      ]),
    );
  });

  it("a failed create-and-activate deletes its draft and leaves no invoice", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);
    await fake.client.setAccountVerified(creator.stripeAccountId, false);

    const result = await adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "Create and activate",
      status: "active",
      lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
    });

    expect(result?.serverError).toMatch(/not fully verified on Stripe/);
    expect(stripeInvoices(customerId)).toEqual([]);
    expect(await prisma.campaign.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("a create-and-activate that fails after finalizing voids the open invoice", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);
    const held = fake.services.holdNext(STRIPE_ROUTES.sendInvoice);

    const creating = adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "Create and activate",
      status: "active",
      lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
    });
    await held.arrived;
    const invoiceRow = await prisma.invoice.findFirstOrThrow();
    await prisma.campaign.updateMany({ data: { status: "cancelled" } });
    held.release();
    const result = await creating;

    expect(result?.serverError).toBe(
      'Campaign cannot be activated from status "cancelled"',
    );
    const [invoice] = stripeInvoices(customerId);
    expect(stripeInvoices(customerId)).toEqual([
      expect.objectContaining({ status: "void" }),
    ]);
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([
      expect.objectContaining({
        path: expect.stringContaining(invoice.id),
        idempotencyKey: `invoice-${invoiceRow.id}-create-and-activate-rollback-void`,
      }),
    ]);
    expect(await prisma.campaign.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("a replacement retried after a failed send repeats every Stripe write on the same key", async () => {
    const dead = await campaignWithDeadInvoice();
    const key = `campaign-${dead.campaignId}-replacement-${dead.invoice.id}`;
    fake.services.failNext(STRIPE_ROUTES.sendInvoice, { status: 500 });

    const failed = await adminIssueReplacementInvoiceAction({
      campaignId: dead.campaignId,
    });
    const firstKeys = stripeWrites().map((r) => r.idempotencyKey);
    fake.services.clearTraffic();
    const retried = await adminIssueReplacementInvoiceAction({
      campaignId: dead.campaignId,
    });

    expect(failed?.serverError).toBeDefined();
    expect(retried?.data?.id).toBeDefined();
    expect(firstKeys).toEqual([
      `${key}-create`,
      `${key}-item`,
      `${key}-due-date`,
      `${key}-finalize`,
      `${key}-send`,
    ]);
    expect(stripeWrites().map((r) => r.idempotencyKey)).toEqual(firstKeys);
    expect(
      await prisma.invoice.count({ where: { campaignId: dead.campaignId } }),
    ).toBe(2);
  });

  it("refuses a second replacement while the first is still live", async () => {
    const dead = await campaignWithDeadInvoice();
    await adminIssueReplacementInvoiceAction({ campaignId: dead.campaignId });
    fake.services.clearTraffic();

    const second = await adminIssueReplacementInvoiceAction({
      campaignId: dead.campaignId,
    });

    expect(second?.serverError).toBeDefined();
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([]);
    expect(payableStripeInvoices(dead.customerId)).toHaveLength(1);
  });
});

describe("invariant: a Stripe failure leaves the database unchanged", () => {
  const unchanged = (before: Awaited<ReturnType<typeof campaignRows>>) => ({
    ...before,
    updatedAt: expect.any(Date),
    invoices: before.invoices.map((invoice) => ({
      ...invoice,
      updatedAt: expect.any(Date),
    })),
  });

  it.each<[string, RouteKey]>([
    ["the draft sync", STRIPE_ROUTES.updateInvoice],
    ["the finalize", STRIPE_ROUTES.finalizeInvoice],
    ["the send", STRIPE_ROUTES.sendInvoice],
  ])(
    "activation leaves the draft as it was when %s fails",
    async (_step, route) => {
      const draft = await draftCampaign({ amounts: [300, 200] });
      const before = await campaignRows(draft.campaignId);
      fake.services.failNext(route, { status: 500 });

      const result = await activate(draft.campaignId);

      expect(result?.serverError).toBeDefined();
      const after = await campaignRows(draft.campaignId);
      expect({ ...after, invoices: [] }).toEqual({
        ...unchanged(before),
        invoices: [],
      });
      expect(after.payouts).toEqual([]);
      const invoiceKeys = (rows: typeof before) =>
        rows.invoices.map(({ id, stripeInvoiceId, stripeInvoiceStatus }) => ({
          id,
          stripeInvoiceId,
          stripeInvoiceStatus,
        }));
      expect(invoiceKeys(after)).toEqual(invoiceKeys(before));
      expect(invoiceKeys(after)).toEqual([
        expect.objectContaining({ stripeInvoiceStatus: "draft" }),
      ]);
    },
  );

  it("a brand switch whose new Stripe draft fails keeps the campaign on its old brand, with its draft invoice (#910)", async () => {
    const draft = await draftCampaign();
    const before = await campaignRows(draft.campaignId);
    const [oldDraft] = stripeInvoices(draft.customerId);
    const newCustomer = await fake.client.seedCustomer();
    const newBrand = await seedBrand({ stripeCustomerId: newCustomer });
    fake.services.failNext(STRIPE_ROUTES.createInvoice, { status: 500 });

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: newBrand.brandId,
      data: {},
    });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await campaignRows(draft.campaignId)).toEqual(before);
    expect(await fake.client.getInvoice(oldDraft.id)).toMatchObject({
      status: "draft",
    });
    expect(stripeInvoices(newCustomer)).toEqual([]);
  });

  it("a brand switch whose old Stripe draft delete fails keeps the old draft and leaves no draft on the new brand (#910)", async () => {
    const draft = await draftCampaign();
    const before = await campaignRows(draft.campaignId);
    const [oldDraft] = stripeInvoices(draft.customerId);
    const newCustomer = await fake.client.seedCustomer();
    const newBrand = await seedBrand({ stripeCustomerId: newCustomer });
    fake.services.failNext(STRIPE_ROUTES.deleteInvoice, { status: 500 });

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: newBrand.brandId,
      data: {},
    });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await campaignRows(draft.campaignId)).toEqual(before);
    expect(await fake.client.getInvoice(oldDraft.id)).toMatchObject({
      status: "draft",
    });
    expect(stripeInvoices(newCustomer)).toEqual([]);
  });

  it("a draft save with a line item of another campaign makes no Stripe request and changes nothing (#1095)", async () => {
    const a = await draftCampaign({ amounts: [500] });
    const b = await draftCampaign({ amounts: [300] });
    const beforeA = await campaignRows(a.campaignId);
    const beforeB = await campaignRows(b.campaignId);
    const stripeBefore = structuredClone(stripeInvoices(a.customerId));
    fake.services.clearTraffic();

    const result = await adminUpdateCampaignAction({
      id: a.campaignId,
      brandId: a.brand.brandId,
      data: {
        lineItems: [
          {
            id: beforeB.lineItems[0].id,
            amount: major(900),
            creatorId: a.creator.creatorId,
          },
        ],
      },
    });

    expect(result?.serverError).toBe(
      "A line item does not belong to this campaign.",
    );
    expect(fake.services.requests()).toEqual([]);
    expect(stripeInvoices(a.customerId)).toEqual(stripeBefore);
    expect(await campaignRows(a.campaignId)).toEqual(beforeA);
    expect(await campaignRows(b.campaignId)).toEqual(beforeB);
  });

  it("a brand switch with a line item of another campaign makes no Stripe request and leaves the draft on the old brand (#1095)", async () => {
    const a = await draftCampaign({ amounts: [500] });
    const b = await draftCampaign({ amounts: [300] });
    const beforeA = await campaignRows(a.campaignId);
    const beforeB = await campaignRows(b.campaignId);
    const [oldDraft] = stripeInvoices(a.customerId);
    const newCustomer = await fake.client.seedCustomer();
    const newBrand = await seedBrand({ stripeCustomerId: newCustomer });
    fake.services.clearTraffic();

    const result = await adminUpdateCampaignAction({
      id: a.campaignId,
      brandId: newBrand.brandId,
      data: {
        lineItems: [
          {
            id: beforeB.lineItems[0].id,
            amount: major(900),
            creatorId: a.creator.creatorId,
          },
        ],
      },
    });

    expect(result?.serverError).toBe(
      "A line item does not belong to this campaign.",
    );
    expect(fake.services.requests()).toEqual([]);
    expect(await fake.client.getInvoice(oldDraft.id)).toMatchObject({
      status: "draft",
    });
    expect(stripeInvoices(newCustomer)).toEqual([]);
    expect(await campaignRows(a.campaignId)).toEqual(beforeA);
    expect(await campaignRows(b.campaignId)).toEqual(beforeB);
  });

  it("a draft save whose Stripe sync fails writes nothing", async () => {
    const draft = await draftCampaign({ amounts: [300] });
    const before = await campaignRows(draft.campaignId);
    fake.services.failNext(STRIPE_ROUTES.updateInvoice, { status: 500 });

    const result = await adminUpdateCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
      data: {
        name: "Renamed",
        referenceId: "PO-1",
        lineItems: [
          {
            id: before.lineItems[0].id,
            amount: major(900),
            creatorId: draft.creator.creatorId,
          },
        ],
      },
    });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await campaignRows(draft.campaignId)).toEqual(before);
  });

  it("a create whose Stripe draft fails leaves no campaign", async () => {
    const customerId = await fake.client.seedCustomer();
    const brand = await seedBrand({ stripeCustomerId: customerId });
    const creator = await seedCreatorWithVerifiedConnect(fake.client);
    fake.services.failNext(STRIPE_ROUTES.createInvoice, { status: 500 });

    const result = await adminCreateCampaignAction({
      brandId: brand.brandId,
      name: "Never saved",
      lineItems: [{ amount: major(100), creatorId: creator.creatorId }],
    });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await prisma.campaign.count()).toBe(0);
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("a duplicate whose Stripe draft fails leaves no copy", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.createInvoice, { status: 500 });

    const result = await adminDuplicateCampaignAction({ id: draft.campaignId });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await prisma.campaign.count()).toBe(1);
  });

  it("deleting a draft whose Stripe delete fails keeps the campaign and its invoice", async () => {
    const draft = await draftCampaign();
    const before = await campaignRows(draft.campaignId);
    fake.services.failNext(STRIPE_ROUTES.deleteInvoice, { status: 500 });

    const result = await adminDeleteCampaignAction({
      id: draft.campaignId,
      brandId: draft.brand.brandId,
    });

    expect(result?.serverError).toMatch(
      /^Stripe could not save the draft invoice/,
    );
    expect(await campaignRows(draft.campaignId)).toEqual(before);
  });

  it("cancelling when Stripe refuses the void keeps the campaign active with its payouts", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const before = await campaignRows(active.campaignId);
    fake.services.failNext(STRIPE_ROUTES.voidInvoice, { status: 400 });

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toMatch(/^Stripe could not void the invoice: /);
    expect(await campaignRows(active.campaignId)).toEqual(unchanged(before));
    expect(stripeInvoices(active.customerId)).toEqual([
      expect.objectContaining({ status: "open" }),
    ]);
  });

  it("cancelling when Stripe cannot be read touches nothing", async () => {
    const active = await activeCampaign();
    const before = await campaignRows(active.campaignId);
    fake.services.failNext(STRIPE_ROUTES.getInvoice, { status: 500 });

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(
      "Could not load the invoice from Stripe. Try again.",
    );
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect(await campaignRows(active.campaignId)).toEqual(before);
  });

  it("voiding when Stripe refuses keeps the campaign active with its payouts", async () => {
    const active = await activeCampaign();
    const before = await campaignRows(active.campaignId);
    fake.services.failNext(STRIPE_ROUTES.voidInvoice, { status: 400 });

    const result = await adminVoidInvoiceAction({
      invoiceId: active.invoice.id,
    });

    expect(result?.serverError).toBeDefined();
    expect(await campaignRows(active.campaignId)).toEqual(unchanged(before));
  });

  it("a replacement whose finalize fails records no new invoice", async () => {
    const dead = await campaignWithDeadInvoice();
    fake.services.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 500 });

    const result = await adminIssueReplacementInvoiceAction({
      campaignId: dead.campaignId,
    });

    expect(result?.serverError).toBeDefined();
    expect(
      await prisma.invoice.findMany({
        where: { campaignId: dead.campaignId },
        select: { id: true },
      }),
    ).toEqual([{ id: dead.invoice.id }]);
    expect((await campaign(dead.campaignId)).status).toBe("active");
  });
});

it("the duplicate action makes a draft copy with its own draft invoice", async () => {
  const draft = await draftCampaign({ amounts: [300, 200] });

  const copyId = await redirectedCampaignId(
    adminDuplicateCampaignAction({ id: draft.campaignId }),
  );

  const copy = await campaignRows(copyId);
  expect(copy).toMatchObject({
    name: "Spring launch (copy)",
    status: "draft",
    brandId: draft.brand.brandId,
  });
  expect(copy.lineItems.map((item) => item.amount)).toEqual([30_000, 20_000]);
  expect(await latestInvoice(copyId)).toMatchObject({
    stripeInvoiceStatus: "draft",
    stripeInvoiceAmountDue: 50_000,
  });
  expect(stripeInvoices(draft.customerId)).toHaveLength(2);
});
