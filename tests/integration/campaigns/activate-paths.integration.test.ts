import { describe, expect, it } from "vitest";
import {
  activateCampaign,
  issueCampaignInvoice,
} from "@/features/campaigns/activate";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { captureLogs } from "../logs";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaignRows,
  draftCampaign,
  logEntries,
  stripeWrites,
} from "./scenario";

const UNKNOWN_ID = "6b0000000000000000000000";
const DUE = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

describe("activation through the action", () => {
  it("logs the activated invoice, brand, total and line item count", async () => {
    const draft = await draftCampaign({ amounts: [300, 200] });
    const logged = captureLogs();

    await activate(draft.campaignId);

    const rows = await campaignRows(draft.campaignId);
    const [invoice] = rows.invoices;
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Campaign activated: invoice and payouts created",
        campaignId: draft.campaignId,
        brandId: draft.brand.brandId,
        invoiceId: invoice.id,
        stripeInvoiceId: invoice.stripeInvoiceId,
        totalAmountCents: 50_000,
        lineItemCount: 2,
      }),
    );
  });

  it("shows why Stripe could not sync the draft, and stays a draft", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.updateInvoice, { status: 500 });

    const result = await activate(draft.campaignId);

    expect(result).toEqual({
      serverError: `Stripe could not save the draft invoice: Injected failure for ${STRIPE_ROUTES.updateInvoice}.`,
    });
    const rows = await campaignRows(draft.campaignId);
    expect(rows.status).toBe("draft");
    expect(rows.activationStartedAt).toBeNull();
    expect(rows.payouts).toEqual([]);
  });
});

describe("activateCampaign, called directly", () => {
  it("refuses a campaign that does not exist", async () => {
    expect(await activateCampaign(UNKNOWN_ID, { dueDate: DUE })).toEqual({
      kind: "failed",
      reason: "Campaign not found",
    });
  });

  it("refuses a campaign that is no longer a draft, and calls no Stripe", async () => {
    const active = await activeCampaign();

    expect(await activateCampaign(active.campaignId, { dueDate: DUE })).toEqual(
      {
        kind: "failed",
        reason: 'Campaign cannot be activated from status "active"',
      },
    );
    expect(fake.services.requests()).toEqual([]);
  });
});

describe("issueCampaignInvoice, called directly", () => {
  it("refuses a campaign that does not exist", async () => {
    expect(await issueCampaignInvoice(UNKNOWN_ID, DUE, new Date())).toEqual({
      kind: "failed",
      reason: "Campaign not found",
    });
  });

  it("returns an invoice that already left the draft state as it is", async () => {
    const active = await activeCampaign();

    const result = await issueCampaignInvoice(
      active.campaignId,
      DUE,
      new Date(),
    );

    expect(result).toEqual({
      kind: "issued",
      invoice: expect.objectContaining({
        id: active.invoice.id,
        stripeInvoiceStatus: "open",
      }),
    });
    expect(stripeWrites()).toEqual([]);
  });

  it("refuses a brand that lost its Stripe customer, before any Stripe call", async () => {
    const draft = await draftCampaign();
    await prisma.brand.update({
      where: { id: draft.brand.brandId },
      data: { stripeCustomerId: null },
    });

    expect(
      await issueCampaignInvoice(draft.campaignId, DUE, new Date()),
    ).toEqual({
      kind: "failed",
      reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(fake.services.requests()).toEqual([]);
  });

  it("maps a Stripe failure on the draft sync to its reason", async () => {
    const draft = await draftCampaign();
    fake.services.failNext(STRIPE_ROUTES.updateInvoice, { status: 500 });

    expect(
      await issueCampaignInvoice(draft.campaignId, DUE, new Date()),
    ).toEqual({
      kind: "failed",
      reason: `Stripe could not save the draft invoice: Injected failure for ${STRIPE_ROUTES.updateInvoice}.`,
    });
  });
});
