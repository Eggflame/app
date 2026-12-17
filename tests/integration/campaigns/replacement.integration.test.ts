import { describe, expect, it } from "vitest";
import { MISSING_EU_VAT_ID_MESSAGE } from "@/features/brands/vat-treatment";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { captureLogs } from "../logs";
import { fake } from "../stripe";
import {
  activeCampaign,
  type DraftOptions,
  latestInvoice,
  logEntries,
  payouts,
  stripeInvoices,
  stripeWrites,
} from "./scenario";

const BERLIN = {
  line1: "Hauptstr. 1",
  line2: null,
  city: "Berlin",
  state: null,
  postalCode: "10115",
  country: "DE",
};

async function deadInvoiceCampaign(options: DraftOptions = {}) {
  const active = await activeCampaign(options);
  const [payout] = await payouts(active.campaignId);
  await prisma.deliverable.updateMany({ data: { status: "approved" } });
  await adminReleaseSinglePayoutAction({
    payoutId: payout.id,
    allowUnpaidInvoice: true,
  });
  await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
  fake.services.clearTraffic();
  return active;
}

const replace = (campaignId: string) =>
  adminIssueReplacementInvoiceAction({ campaignId });

describe("issuing a replacement invoice", () => {
  it("bills the campaign total again, records it and logs which invoice it replaced", async () => {
    const dead = await deadInvoiceCampaign({ amounts: [300, 200] });
    const logged = captureLogs();

    const result = await replace(dead.campaignId);

    const replacement = await latestInvoice(dead.campaignId);
    expect(result).toEqual({ data: { id: replacement.id } });
    expect(replacement).toMatchObject({
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 50_000,
      brandId: dead.brand.brandId,
      currency: "EUR",
    });
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Replacement brand invoice issued",
        campaignId: dead.campaignId,
        replacedInvoiceId: dead.invoice.id,
        invoiceId: replacement.id,
        stripeInvoiceId: replacement.stripeInvoiceId,
      }),
    );
  });

  it("prints the reverse charge footer for a brand with an EU VAT ID", async () => {
    const dead = await deadInvoiceCampaign({
      brand: { billingAddress: BERLIN, taxId: "DE123456789" },
    });

    await replace(dead.campaignId);

    const replacement = await latestInvoice(dead.campaignId);
    expect(
      stripeInvoices(dead.customerId).find(
        (i) => i.id === replacement.stripeInvoiceId,
      ),
    ).toMatchObject({
      default_tax_rates: [],
      footer: expect.stringContaining("Customer VAT ID: DE123456789"),
    });
  });
  it("a retried replacement invoice bills the brand once", async () => {
    const dead = await deadInvoiceCampaign({ amounts: [300, 200] });
    const key = `campaign-${dead.campaignId}-replacement-${dead.invoice.id}`;
    fake.services.failNext(STRIPE_ROUTES.sendInvoice, { status: 500 });

    const failed = await replace(dead.campaignId);
    const retried = await replace(dead.campaignId);
    const repeated = await replace(dead.campaignId);

    expect(failed?.serverError).toBeDefined();
    const replacement = await latestInvoice(dead.campaignId);
    expect(retried).toEqual({ data: { id: replacement.id } });
    expect(repeated?.serverError).toBeDefined();
    expect(
      stripeInvoices(dead.customerId).filter(
        (i) => i.id !== dead.invoice.stripeInvoiceId,
      ),
    ).toEqual([
      expect.objectContaining({
        id: replacement.stripeInvoiceId,
        status: "open",
        sent_at: expect.any(Number),
      }),
    ]);
    expect(
      [...fake.services.stripe.store.invoiceItems.values()]
        .filter((item) => item.invoice === replacement.stripeInvoiceId)
        .map((item) => item.amount),
    ).toEqual([50_000]);
    expect(
      fake.services
        .requests()
        .filter((r) => r.idempotencyKey?.startsWith(key))
        .map((r) => [r.route, r.idempotencyKey, r.injectedFailure]),
    ).toEqual([
      [STRIPE_ROUTES.createInvoice, `${key}-create`, false],
      [STRIPE_ROUTES.createInvoiceItem, `${key}-item`, false],
      [STRIPE_ROUTES.updateInvoice, `${key}-due-date`, false],
      [STRIPE_ROUTES.finalizeInvoice, `${key}-finalize`, false],
      [STRIPE_ROUTES.sendInvoice, `${key}-send`, true],
      [STRIPE_ROUTES.createInvoice, `${key}-create`, false],
      [STRIPE_ROUTES.createInvoiceItem, `${key}-item`, false],
      [STRIPE_ROUTES.updateInvoice, `${key}-due-date`, false],
      [STRIPE_ROUTES.finalizeInvoice, `${key}-finalize`, false],
      [STRIPE_ROUTES.sendInvoice, `${key}-send`, false],
    ]);
  });
});

describe("a replacement invoice is refused", () => {
  async function expectRefused(campaignId: string, serverError: string) {
    const before = await prisma.invoice.count({ where: { campaignId } });

    const result = await replace(campaignId);

    expect(result).toEqual({ serverError });
    expect(stripeWrites()).toEqual([]);
    expect(await prisma.invoice.count({ where: { campaignId } })).toBe(before);
  }

  it("for a campaign that does not exist", async () => {
    expect(await replace("6b0000000000000000000000")).toEqual({
      serverError: "Campaign not found",
    });
  });

  it("for an archived campaign", async () => {
    const dead = await deadInvoiceCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: dead.campaignId,
      archived: true,
    });

    await expectRefused(
      dead.campaignId,
      "Unarchive the campaign before issuing a replacement invoice.",
    );
  });

  it("while the stored row is stale and Stripe still holds the invoice open", async () => {
    const active = await activeCampaign();
    const [payout] = await payouts(active.campaignId);
    await prisma.deliverable.updateMany({ data: { status: "approved" } });
    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });
    await prisma.invoice.update({
      where: { id: active.invoice.id },
      data: { stripeInvoiceStatus: "void" },
    });
    fake.services.clearTraffic();

    await expectRefused(
      active.campaignId,
      "The current invoice is open. A replacement is only possible after it is void or uncollectible.",
    );
  });

  it("for a brand that lost its Stripe customer", async () => {
    const dead = await deadInvoiceCampaign();
    await prisma.brand.update({
      where: { id: dead.brand.brandId },
      data: { stripeCustomerId: null },
    });

    await expectRefused(dead.campaignId, BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
  });

  it("for a reverse charge brand without an EU VAT ID", async () => {
    const dead = await deadInvoiceCampaign({
      brand: { billingAddress: BERLIN, taxId: "DE123456789" },
    });
    await prisma.brand.update({
      where: { id: dead.brand.brandId },
      data: { taxId: null },
    });

    await expectRefused(dead.campaignId, MISSING_EU_VAT_ID_MESSAGE);
  });

  it("for a total above the invoice limit", async () => {
    const dead = await deadInvoiceCampaign();
    await prisma.campaign.update({
      where: { id: dead.campaignId },
      data: { platformFeeAmount: 100_000_000 },
    });

    await expectRefused(
      dead.campaignId,
      "Invoice total can be at most 999,999.99",
    );
  });
});
