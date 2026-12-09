import { describe, expect, it } from "vitest";
import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions/admin-retry-campaign-invoice";
import { syncInvoiceFromStripeQuietly } from "@/features/invoices/sync";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { captureLogs, logEntries } from "../logs";
import {
  activeCampaign,
  deliverWebhook,
  payBrandInvoice,
} from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaignWithoutInvoice,
  invoiceRow,
  invoiceRows,
  stripeInvoice,
  voidInStripe,
} from "./scenario";

const invoiceEvent = (stripeInvoiceId: string) => ({
  id: stripeInvoiceId,
  object: "invoice",
});

async function openCampaign() {
  const scenario = await activeCampaign({ lineAmounts: [30_000] });
  const invoice = await invoiceRow(scenario.stripeInvoiceId);
  return { ...scenario, invoiceId: invoice.id };
}

describe("what the brand invoice webhooks log", () => {
  it("names the invoice and campaign it reconciles on invoice.paid", async () => {
    const scenario = await openCampaign();
    const logged = captureLogs();

    await payBrandInvoice(scenario.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Invoice paid, reconciling campaign",
        invoiceId: scenario.invoiceId,
        campaignId: scenario.campaign.campaignId,
      }),
    );
    expect(logged()).not.toContain("Could not read funds availability");
  });

  it("warns with the invoice when it cannot read when the funds land", async () => {
    const scenario = await openCampaign();
    await fake.client.payInvoice(scenario.stripeInvoiceId);
    await fake.client.failNext(STRIPE_ROUTES.getCharge, { status: 400 });
    const logged = captureLogs();

    await deliverWebhook(
      "invoice.paid",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: "Could not read funds availability for paid invoice",
        invoiceId: scenario.invoiceId,
        stripeInvoiceId: scenario.stripeInvoiceId,
        error: expect.anything(),
      }),
    );
  });

  it("reports the campaign it returned to draft on invoice.voided", async () => {
    const scenario = await openCampaign();
    voidInStripe(scenario.stripeInvoiceId);
    const logged = captureLogs();

    await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Processed invoice.voided",
        invoiceId: scenario.invoiceId,
        campaignId: scenario.campaign.campaignId,
        kind: "reverted",
      }),
    );
    expect(logged()).not.toContain("could not return to draft");
  });

  it("reports why the campaign could not return to draft after a payout left", async () => {
    const scenario = await openCampaign();
    await adminReleaseSinglePayoutAction({
      payoutId: scenario.payoutIds[0],
      allowUnpaidInvoice: true,
    });
    voidInStripe(scenario.stripeInvoiceId);
    const logged = captureLogs();

    await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message: "Invoice voided but campaign could not return to draft",
        invoiceId: scenario.invoiceId,
        campaignId: scenario.campaign.campaignId,
        reason: expect.stringContaining("already been released"),
      }),
    );
    expect(logged()).not.toContain("Processed invoice.voided");
  });

  it("names the brand whose draft was deleted on Stripe", async () => {
    const scenario = await openCampaign();
    await prisma.invoice.update({
      where: { id: scenario.invoiceId },
      data: { stripeInvoiceStatus: "draft" },
    });
    fake.services.stripe.store.invoices.delete(scenario.stripeInvoiceId);
    const logged = captureLogs();

    await deliverWebhook(
      "invoice.deleted",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: "Draft invoice deleted in Stripe; removed app row",
        invoiceId: scenario.invoiceId,
        campaignId: scenario.campaign.campaignId,
        brandId: scenario.brand.brandId,
      }),
    );
    expect(logged()).not.toContain("unknown invoice");
  });

  it("warns about an invoice.deleted for an invoice the app does not hold", async () => {
    const logged = captureLogs();

    await deliverWebhook("invoice.deleted", invoiceEvent("in_not_ours"));

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: "Received invoice.deleted for unknown invoice",
        stripeInvoiceId: "in_not_ours",
      }),
    );
  });

  it("warns about an invoice event for an invoice the app does not hold", async () => {
    const scenario = await openCampaign();
    const other = await fake.client.seedInvoice({
      customer: stripeInvoice(scenario.stripeInvoiceId).customer,
      amountCents: 1_000,
    });
    const logged = captureLogs();

    await deliverWebhook("invoice.updated", invoiceEvent(other));

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: "Received Stripe invoice webhook for unknown invoice",
        stripeInvoiceId: other,
      }),
    );
  });
});

describe("what the brand invoice sync logs", () => {
  it("logs the Stripe read failure and the stored row it kept", async () => {
    const scenario = await openCampaign();
    await fake.client.failNext(STRIPE_ROUTES.getInvoice, { status: 400 });
    const logged = captureLogs();

    await syncInvoiceFromStripeQuietly(scenario.stripeInvoiceId);

    expect(logEntries(logged)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "ERROR",
          message: "Failed to retrieve Stripe invoice",
          stripeInvoiceId: scenario.stripeInvoiceId,
          error: expect.anything(),
        }),
        expect.objectContaining({
          severity: "WARN",
          message:
            "Failed to refresh invoice from Stripe on page load; showing stored row",
          stripeInvoiceId: scenario.stripeInvoiceId,
          error: expect.anything(),
        }),
      ]),
    );
  });

  it("logs no warning or error when the refresh succeeds", async () => {
    const scenario = await openCampaign();
    const logged = captureLogs();

    await syncInvoiceFromStripeQuietly(scenario.stripeInvoiceId);

    expect(
      logEntries(logged).filter((entry) => entry.severity !== "INFO"),
    ).toEqual([]);
  });
});

describe("what the campaign invoice retry logs", () => {
  it("names the campaign and the invoice it issued", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    const logged = captureLogs();

    await adminRetryCampaignInvoiceAction({
      campaignId: seeded.campaign.campaignId,
    });

    const [stored] = await invoiceRows(seeded.campaign.campaignId);
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Campaign invoice retried",
        campaignId: seeded.campaign.campaignId,
        invoiceId: stored.id,
      }),
    );
  });
});
