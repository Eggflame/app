import { afterEach, describe, expect, it, vi } from "vitest";
import { brandUpdateBillingInfoAction } from "@/features/brand-app/actions/update-billing-info";
import { adminSaveBillingInfoAction } from "@/features/brands/actions/admin-save-billing-info";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { email } from "@/lib/email";
import { stripe } from "@/lib/stripe";
import { prisma } from "../../helpers/db";
import {
  activate,
  activeCampaign,
  draftCampaign,
  latestInvoice,
  logEntries,
  payouts,
} from "../campaigns/scenario";
import { captureLogs } from "../logs";
import { signInAsAdmin, signInAsMember } from "../members";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";
import { stripeInvoice } from "./scenario";

const FINANCE = "finance@northwind.example.test";
const CONTACT = "contact@northwind.example.test";
const BILLING = "billing@northwind.example.test";

afterEach(() => {
  vi.restoreAllMocks();
});

function spySend() {
  return vi.spyOn(email, "send").mockResolvedValue(undefined);
}

const sentTo = (send: ReturnType<typeof spySend>) =>
  send.mock.calls.map(([options]) => options.to).sort();

async function setRecipients(brandId: string, recipients: string[]) {
  await prisma.brand.update({
    where: { id: brandId },
    data: { billingEmail: BILLING, invoiceRecipients: recipients },
  });
}

async function sentInvoice(recipients = [FINANCE, CONTACT]) {
  const active = await activeCampaign();
  await setRecipients(active.brand.brandId, recipients);
  return active;
}

const invoiceSent = (stripeInvoiceId: string) =>
  deliverWebhook("invoice.sent", { id: stripeInvoiceId, object: "invoice" });

const claims = (invoiceId: string) =>
  prisma.invoiceRecipientEmail.findMany({ where: { invoiceId } });

describe("the invoice email to a brand's extra recipients", () => {
  it("each extra recipient gets one email per invoice", async () => {
    const { invoice } = await sentInvoice();
    const send = spySend();

    const answers = await Promise.all([
      invoiceSent(invoice.stripeInvoiceId),
      invoiceSent(invoice.stripeInvoiceId),
      invoiceSent(invoice.stripeInvoiceId),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(sentTo(send)).toEqual([CONTACT, FINANCE]);
    const row = await latestInvoice(invoice.campaignId);
    const [{ subject, html, text = "" }] = send.mock.calls[0];
    expect(subject).toBe(
      `Invoice ${row.stripeInvoiceNumber} for ${await brandName(row.brandId)}`,
    );
    expect(html).toContain(row.stripeInvoiceHostedUrl);
    expect(html).toContain(row.stripeInvoicePdf);
    expect(html).toContain("View invoice");
    expect(html).toContain("Spring launch");
    expect(text).toContain("Total: €500.00");
    expect((await claims(invoice.id)).map((c) => c.email).sort()).toEqual([
      CONTACT,
      FINANCE,
    ]);
  });

  it("a redelivered invoice.sent sends no second email", async () => {
    const { invoice } = await sentInvoice();
    const send = spySend();
    const first = await invoiceSent(invoice.stripeInvoiceId);

    const again = await deliverWebhook(
      "invoice.sent",
      { id: invoice.stripeInvoiceId, object: "invoice" },
      first.event,
    );

    expect(again.status).toBe(200);
    expect(sentTo(send)).toEqual([CONTACT, FINANCE]);
  });

  it("a failed send is logged, the other addresses still get it, the webhook succeeds, and the claim is released", async () => {
    const { invoice } = await sentInvoice();
    const send = spySend().mockImplementation(async ({ to }) => {
      if (to === FINANCE) throw new Error("SMTP relay refused the connection");
    });
    const logged = captureLogs();

    const { status } = await invoiceSent(invoice.stripeInvoiceId);

    expect(status).toBe(200);
    expect(sentTo(send)).toEqual([CONTACT, FINANCE]);
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message:
          "Invoice email to an extra recipient failed; released its claim",
        invoiceId: invoice.id,
      }),
    );
    expect(logged()).not.toContain(FINANCE);
    expect((await claims(invoice.id)).map((c) => c.email)).toEqual([CONTACT]);

    send.mockClear();
    send.mockResolvedValue(undefined);
    await invoiceSent(invoice.stripeInvoiceId);

    expect(sentTo(send)).toEqual([FINANCE]);
  });

  it("a brand with no extra recipients sends nothing", async () => {
    const { invoice } = await sentInvoice([]);
    const send = spySend();

    const { status } = await invoiceSent(invoice.stripeInvoiceId);

    expect(status).toBe(200);
    expect(send).not.toHaveBeenCalled();
    expect(await claims(invoice.id)).toEqual([]);
  });

  it("skips a recipient that has since become the billing email", async () => {
    const { invoice } = await sentInvoice([FINANCE, BILLING.toUpperCase()]);
    const send = spySend();

    await invoiceSent(invoice.stripeInvoiceId);

    expect(sentTo(send)).toEqual([FINANCE]);
  });

  it("sends nothing for a draft invoice", async () => {
    const { invoice } = await sentInvoice();
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { stripeInvoiceStatus: "draft" },
    });
    stripeInvoice(invoice.stripeInvoiceId).status = "draft";
    const send = spySend();

    await invoiceSent(invoice.stripeInvoiceId);

    expect(send).not.toHaveBeenCalled();
  });

  it("a replacement invoice sends its own email", async () => {
    const { invoice, campaignId, brand } = await sentInvoice([FINANCE]);
    const send = spySend();
    await invoiceSent(invoice.stripeInvoiceId);
    const [payout] = await payouts(campaignId);
    await prisma.deliverable.updateMany({ data: { status: "approved" } });
    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });
    await stripe.invoices.voidInvoice(invoice.stripeInvoiceId);

    await adminIssueReplacementInvoiceAction({ campaignId });
    const replacement = await latestInvoice(campaignId);
    await invoiceSent(replacement.stripeInvoiceId);

    expect(replacement.id).not.toBe(invoice.id);
    expect(replacement.brandId).toBe(brand.brandId);
    expect(
      send.mock.calls.map(([options]) => [options.to, options.html]),
    ).toEqual([
      [FINANCE, expect.stringContaining(invoice.stripeInvoiceHostedUrl ?? "")],
      [
        FINANCE,
        expect.stringContaining(replacement.stripeInvoiceHostedUrl ?? ""),
      ],
    ]);
  });

  it("the recipients are never sent to Stripe", async () => {
    const draft = await draftCampaign();
    spySend();
    const recipients = [FINANCE, CONTACT];
    const billing = {
      billingEmail: BILLING,
      billingAddress: {
        line1: "1 Main St",
        city: "Austin",
        postalCode: "73301",
        country: "US",
      },
      taxId: "",
      taxIdType: "",
      invoiceRecipients: recipients,
    };

    expect(
      await adminSaveBillingInfoAction({
        ...billing,
        organizationId: draft.brand.organizationId,
        currency: "EUR",
        paymentTerms: 30,
      }),
    ).toEqual({ data: { success: true } });
    await signInAsMember(draft.brand.organizationId);
    expect(await brandUpdateBillingInfoAction(billing)).toEqual({
      data: { success: true },
    });
    signInAsAdmin();
    await activate(draft.campaignId);
    const invoice = await latestInvoice(draft.campaignId);
    await invoiceSent(invoice.stripeInvoiceId);

    const traffic = JSON.stringify(fake.services.requests());
    expect(fake.services.requests().length).toBeGreaterThan(0);
    for (const recipient of recipients) {
      expect(traffic).not.toContain(recipient);
    }
    expect(traffic).toContain(BILLING);
  });
});

async function brandName(brandId: string) {
  const brand = await prisma.brand.findUniqueOrThrow({
    where: { id: brandId },
    include: { organization: true },
  });
  return brand.organization.name;
}
