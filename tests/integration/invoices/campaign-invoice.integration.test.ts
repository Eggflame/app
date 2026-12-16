import { afterEach, describe, expect, it, vi } from "vitest";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions/admin-retry-campaign-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { activeCampaign, deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaignWithoutInvoice,
  campaignState,
  invoiceRows,
  stripeInvoice,
  stripeInvoicesOf,
  voidInStripe,
} from "./scenario";

const DAY_SECONDS = 24 * 60 * 60;
const HOUR_MS = 60 * 60 * 1000;

const retry = (campaignId: string) =>
  adminRetryCampaignInvoiceAction({ campaignId });

const replace = (campaignId: string) =>
  adminIssueReplacementInvoiceAction({ campaignId });

function createInvoiceRequests() {
  return fake.services.requests(STRIPE_ROUTES.createInvoice);
}

function daysUntilDue(dueDate: number | null) {
  if (dueDate === null) return null;
  return Math.round((dueDate - Date.now() / 1000) / DAY_SECONDS);
}

/** An active campaign whose payout left before the brand paid its open invoice. */
async function releasedEarly() {
  const scenario = await activeCampaign({ lineAmounts: [30_000] });
  const released = await adminReleaseSinglePayoutAction({
    payoutId: scenario.payoutIds[0],
    allowUnpaidInvoice: true,
  });
  if (!released?.data) throw new Error(`Release: ${released?.serverError}`);
  fake.services.clearTraffic();
  const customer = fake.services.stripe.store.invoices.get(
    scenario.stripeInvoiceId,
  )?.customer;
  if (!customer) throw new Error("The brand invoice has no customer");
  return { ...scenario, customer };
}

/** The same campaign after its brand invoice was voided on Stripe and the webhook mirrored it. */
async function releasedThenVoided() {
  const scenario = await releasedEarly();
  voidInStripe(scenario.stripeInvoiceId);
  await deliverWebhook("invoice.voided", {
    id: scenario.stripeInvoiceId,
    object: "invoice",
  });
  fake.services.clearTraffic();
  return scenario;
}

describe("retrying a campaign's brand invoice", () => {
  it("creates, finalizes and sends one invoice for the campaign total and stores it open", async () => {
    const seeded = await activeCampaignWithoutInvoice({
      amounts: [20_000, 15_000],
    });

    const result = await retry(seeded.campaign.campaignId);

    const [stored] = await invoiceRows(seeded.campaign.campaignId);
    expect(result).toEqual({ data: { id: stored.id } });
    const [invoice] = stripeInvoicesOf(seeded.customerId);
    expect(stripeInvoicesOf(seeded.customerId)).toHaveLength(1);
    expect(invoice).toMatchObject({
      status: "open",
      currency: "eur",
      collection_method: "send_invoice",
      sent_at: expect.any(Number),
    });
    expect(stored).toMatchObject({
      stripeInvoiceId: invoice.id,
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 35_000,
      stripeInvoiceFinalizedAt: expect.any(Date),
      currency: "EUR",
    });
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([
      expect.objectContaining({
        idempotencyKey: expect.stringMatching(
          new RegExp(`^invoice-${stored.id}-finalize-\\d{13}-finalize$`),
        ),
      }),
    ]);
    expect(createInvoiceRequests()).toEqual([
      expect.objectContaining({
        input: expect.objectContaining({
          currency: "eur",
          auto_advance: "false",
          pending_invoice_items_behavior: "exclude",
        }),
      }),
    ]);
    expect(
      [
        ...createInvoiceRequests(),
        ...fake.services.requests(STRIPE_ROUTES.createInvoiceItem),
      ].map((request) => request.idempotencyKey),
    ).toEqual([
      expect.stringMatching(/^stripe-node-retry-/),
      expect.stringMatching(/^stripe-node-retry-/),
    ]);
  });

  it("bills a Dutch brand 21% VAT and prints the campaign reference", async () => {
    const seeded = await activeCampaignWithoutInvoice({ amounts: [10_000] });
    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: {
        billingAddress: {
          line1: "Dam 1",
          city: "Amsterdam",
          postalCode: "1012 JS",
          country: "NL",
        },
      },
    });
    await prisma.campaign.update({
      where: { id: seeded.campaign.campaignId },
      data: { referenceId: "PO-4471" },
    });

    await retry(seeded.campaign.campaignId);

    const [invoice] = stripeInvoicesOf(seeded.customerId);
    expect(invoice.custom_fields).toEqual([
      { name: "Reference Number", value: "PO-4471" },
    ]);
    const [rate] = invoice.default_tax_rates.map((id) =>
      fake.services.stripe.store.taxRates.get(id),
    );
    expect(rate).toMatchObject({ percentage: 21, inclusive: false });
    expect(invoice.auto_advance).toBe(true);
    expect((await invoiceRows(seeded.campaign.campaignId))[0]).toMatchObject({
      stripeInvoiceAmountDue: 12_100,
      stripeInvoiceTax: 2_100,
    });
  });

  it("bills an EU brand outside the Netherlands under the reverse charge, naming its VAT ID", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: {
        billingAddress: {
          line1: "Unter den Linden 1",
          city: "Berlin",
          postalCode: "10117",
          country: "DE",
        },
        taxId: "DE 123456789",
      },
    });

    await retry(seeded.campaign.campaignId);

    const [invoice] = stripeInvoicesOf(seeded.customerId);
    expect(invoice.default_tax_rates).toEqual([]);
    expect(invoice.footer).toBe(
      "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient. Customer VAT ID: DE123456789",
    );
  });

  it("refuses an EU brand outside the Netherlands without a VAT ID, and keeps its draft", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: {
        billingAddress: {
          line1: "Unter den Linden 1",
          city: "Berlin",
          postalCode: "10117",
          country: "DE",
        },
      },
    });

    const result = await retry(seeded.campaign.campaignId);

    expect(result).toEqual({
      serverError:
        "Add the brand's EU VAT ID in its billing settings before invoicing. Reverse charge needs it.",
    });
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([]);
    expect(stripeInvoicesOf(seeded.customerId)).toEqual([
      expect.objectContaining({ status: "draft" }),
    ]);
  });

  it("dates the invoice by the campaign's payment terms over the brand's", async () => {
    const seeded = await activeCampaignWithoutInvoice({
      brandPaymentTerms: 45,
      campaignPaymentTerms: 7,
    });

    await retry(seeded.campaign.campaignId);

    const [invoice] = stripeInvoicesOf(seeded.customerId);
    expect(daysUntilDue(invoice.due_date)).toBe(7);
  });

  it("dates the invoice by the brand's payment terms when the campaign has none", async () => {
    const seeded = await activeCampaignWithoutInvoice({
      brandPaymentTerms: 45,
    });

    await retry(seeded.campaign.campaignId);

    const [invoice] = stripeInvoicesOf(seeded.customerId);
    expect(daysUntilDue(invoice.due_date)).toBe(45);
  });

  it("refuses a draft campaign and points to activation", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await prisma.campaign.update({
      where: { id: seeded.campaign.campaignId },
      data: { status: "draft", activatedAt: null },
    });

    expect(await retry(seeded.campaign.campaignId)).toEqual({
      serverError: "Activate the campaign to create its invoice",
    });
    expect(fake.services.requests()).toEqual([]);
  });

  it.each([
    ["cancelled", { status: "cancelled" as const }],
    ["archived", { archivedAt: new Date() }],
  ])("refuses a %s campaign", async (_name, data) => {
    const seeded = await activeCampaignWithoutInvoice();
    await prisma.campaign.update({
      where: { id: seeded.campaign.campaignId },
      data,
    });

    const result = await retry(seeded.campaign.campaignId);

    expect(result?.serverError).toMatch(/cancelled or archived/i);
    expect(fake.services.requests()).toEqual([]);
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([]);
  });

  it("refuses a campaign that does not exist", async () => {
    expect(await retry("6b0000000000000000000000")).toEqual({
      serverError: "Campaign not found",
    });
  });

  it("surfaces why the invoice could not be issued", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: { stripeCustomerId: null },
    });

    const result = await retry(seeded.campaign.campaignId);

    expect(result?.serverError).toMatch(/stripe customer/i);
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([]);
  });
});

describe("issuing a replacement invoice", () => {
  it("bills the campaign total again once the released campaign's invoice is void, keeping the old row", async () => {
    const scenario = await releasedThenVoided();

    const result = await replace(scenario.campaign.campaignId);

    const rows = await invoiceRows(scenario.campaign.campaignId);
    expect(rows).toHaveLength(2);
    const [old, replacement] = rows;
    expect(result).toEqual({ data: { id: replacement.id } });
    expect(old).toMatchObject({
      stripeInvoiceId: scenario.stripeInvoiceId,
      stripeInvoiceStatus: "void",
    });
    expect(replacement).toMatchObject({
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 30_000,
    });
    const key = `campaign-${scenario.campaign.campaignId}-replacement-${old.id}`;
    expect(
      fake.services.requests().map((request) => request.idempotencyKey),
    ).toEqual(
      expect.arrayContaining([
        `${key}-create`,
        `${key}-item`,
        `${key}-due-date`,
        `${key}-finalize`,
        `${key}-send`,
      ]),
    );
  });

  it("surfaces the gate's reason when no payout was released", async () => {
    const scenario = await activeCampaign({ lineAmounts: [30_000] });
    voidInStripe(scenario.stripeInvoiceId);

    const result = await replace(scenario.campaign.campaignId);

    expect(result).toEqual({
      serverError:
        "No payout was released yet. Void the invoice to return the campaign to draft instead.",
    });
    expect(createInvoiceRequests()).toEqual([]);
  });

  it("refuses an empty campaign id before it reads anything", async () => {
    const result = await replace("");

    expect(result?.validationErrors).toBeDefined();
    expect(fake.services.requests()).toEqual([]);
  });
});

describe("invariant: a campaign gets one brand invoice", () => {
  it("refuses a second retry once the campaign has its invoice", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await retry(seeded.campaign.campaignId);
    fake.services.clearTraffic();

    const result = await retry(seeded.campaign.campaignId);

    expect(result).toEqual({
      serverError: "Campaign already has an invoice",
    });
    expect(fake.services.requests()).toEqual([]);
    expect(stripeInvoicesOf(seeded.customerId)).toHaveLength(1);
    expect(await invoiceRows(seeded.campaign.campaignId)).toHaveLength(1);
  });

  it("leaves one open brand invoice on Stripe and one live invoice row when two retries overlap", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    const held = fake.services.holdNext(STRIPE_ROUTES.createInvoice);

    const first = retry(seeded.campaign.campaignId);
    await held.arrived;
    const second = await retry(seeded.campaign.campaignId);
    held.release();
    const results = [await first, second];

    expect(results.filter((result) => result?.data)).toHaveLength(1);
    expect(
      stripeInvoicesOf(seeded.customerId).map((invoice) => invoice.status),
    ).toEqual(["open"]);
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([
      expect.objectContaining({ stripeInvoiceStatus: "open" }),
    ]);
  });

  it("refuses the retry that loses the overlap before it calls Stripe", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    const held = fake.services.holdNext(STRIPE_ROUTES.createInvoice);

    const first = retry(seeded.campaign.campaignId);
    await held.arrived;
    const requestsBefore = fake.services.requests().length;
    const second = await retry(seeded.campaign.campaignId);
    const requestsDuringSecond =
      fake.services.requests().length - requestsBefore;
    held.release();
    await first;

    expect(second).toEqual({
      serverError:
        "The brand invoice is already being issued. Try again in a moment.",
    });
    expect(requestsDuringSecond).toBe(0);
  });

  it("releases its lock when a retry fails, so the next retry issues the invoice", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });

    const failed = await retry(seeded.campaign.campaignId);
    const next = await retry(seeded.campaign.campaignId);

    expect(failed?.serverError).toBeDefined();
    expect(next?.data).toBeDefined();
    expect(
      stripeInvoicesOf(seeded.customerId).map((invoice) => invoice.status),
    ).toEqual(["open"]);
  });

  it("judges each campaign by its own invoices", async () => {
    await activeCampaign({ lineAmounts: [30_000] });
    const seeded = await activeCampaignWithoutInvoice();

    const result = await retry(seeded.campaign.campaignId);

    expect(result?.data?.id).toBeDefined();
    expect(stripeInvoicesOf(seeded.customerId)).toHaveLength(1);
  });

  it("refuses a retry on a campaign whose invoice is void", async () => {
    const scenario = await releasedThenVoided();

    const result = await retry(scenario.campaign.campaignId);

    expect(result).toEqual({
      serverError: "Campaign already has an invoice",
    });
    expect(createInvoiceRequests()).toEqual([]);
  });

  it.each([
    ["open", async () => undefined],
    ["paid", async (id: string) => await fake.client.payInvoice(id)],
  ])(
    "refuses a replacement while the invoice is %s on Stripe",
    async (status, settle) => {
      const scenario = await releasedEarly();
      await settle(scenario.stripeInvoiceId);

      const result = await replace(scenario.campaign.campaignId);

      expect(result).toEqual({
        serverError: `The current invoice is ${status}. A replacement is only possible after it is void or uncollectible.`,
      });
      expect(createInvoiceRequests()).toEqual([]);
      expect(stripeInvoicesOf(scenario.customer)).toHaveLength(1);
      expect(await invoiceRows(scenario.campaign.campaignId)).toHaveLength(1);
    },
  );

  it("refuses a second replacement while the first is live", async () => {
    const scenario = await releasedThenVoided();
    await replace(scenario.campaign.campaignId);
    fake.services.clearTraffic();

    const result = await replace(scenario.campaign.campaignId);

    expect(result?.serverError).toMatch(/The current invoice is open/);
    expect(createInvoiceRequests()).toEqual([]);
    expect(stripeInvoicesOf(scenario.customer)).toHaveLength(2);
    expect(
      (await invoiceRows(scenario.campaign.campaignId)).map(
        (row) => row.stripeInvoiceStatus,
      ),
    ).toEqual(["void", "open"]);
  });
});

describe("invariant: a retry after a failed finalize reuses the campaign's draft", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function at(time: number) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(time);
  }

  async function failedFinalize() {
    const seeded = await activeCampaignWithoutInvoice();
    await fake.client.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 400 });
    const failed = await retry(seeded.campaign.campaignId);
    if (!failed?.serverError) throw new Error("The finalize did not fail");
    const [draft] = stripeInvoicesOf(seeded.customerId);
    if (draft?.status !== "draft") throw new Error("No draft was left behind");
    return { ...seeded, draft };
  }

  it("finalizes the same Stripe draft an hour later and leaves one open invoice", async () => {
    const seeded = await failedFinalize();
    at(Date.now() + HOUR_MS);

    const result = await retry(seeded.campaign.campaignId);

    expect(result?.data?.id).toBeDefined();
    expect(stripeInvoicesOf(seeded.customerId)).toEqual([
      expect.objectContaining({
        id: seeded.draft.id,
        status: "open",
        sent_at: expect.any(Number),
      }),
    ]);
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([
      expect.objectContaining({
        stripeInvoiceId: seeded.draft.id,
        stripeInvoiceStatus: "open",
      }),
    ]);
    expect(createInvoiceRequests()).toHaveLength(1);
  });

  it("issues each attempt under its own idempotency keys", async () => {
    const first = Date.UTC(2026, 11, 3, 10);
    const second = first + HOUR_MS;
    at(first);
    const seeded = await failedFinalize();
    const [row] = await invoiceRows(seeded.campaign.campaignId);
    at(second);

    await retry(seeded.campaign.campaignId);

    const keys = fake.services
      .requests()
      .filter((request) => request.idempotencyKey?.startsWith("invoice-"))
      .map((request) => request.idempotencyKey);
    expect(keys).toEqual([
      `invoice-${row.id}-finalize-${first}-due-date`,
      `invoice-${row.id}-finalize-${first}-finalize`,
      `invoice-${row.id}-finalize-${second}-due-date`,
      `invoice-${row.id}-finalize-${second}-finalize`,
      `invoice-${row.id}-finalize-${second}-send`,
    ]);
  });

  it("finalizes and sends the existing draft once an EU brand adds its VAT ID, leaving one open reverse-charge invoice", async () => {
    const seeded = await activeCampaignWithoutInvoice({ amounts: [20_000] });
    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: {
        billingAddress: {
          line1: "Unter den Linden 1",
          city: "Berlin",
          postalCode: "10117",
          country: "DE",
        },
      },
    });

    const first = await retry(seeded.campaign.campaignId);
    expect(first).toEqual({
      serverError:
        "Add the brand's EU VAT ID in its billing settings before invoicing. Reverse charge needs it.",
    });
    const [draft] = stripeInvoicesOf(seeded.customerId);
    expect(draft?.status).toBe("draft");

    await prisma.brand.update({
      where: { id: seeded.brand.brandId },
      data: { taxId: "DE123456789", taxIdType: "eu_vat" },
    });

    const second = await retry(seeded.campaign.campaignId);

    expect(second?.data?.id).toBeDefined();
    expect(stripeInvoicesOf(seeded.customerId)).toEqual([
      expect.objectContaining({
        id: draft.id,
        status: "open",
        sent_at: expect.any(Number),
        footer:
          "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient. Customer VAT ID: DE123456789",
      }),
    ]);
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([
      expect.objectContaining({
        stripeInvoiceId: draft.id,
        stripeInvoiceStatus: "open",
      }),
    ]);
    expect(createInvoiceRequests()).toHaveLength(1);
  });

  it("refuses a retry on a paid invoice without a Stripe request", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    await retry(seeded.campaign.campaignId);
    const [row] = await invoiceRows(seeded.campaign.campaignId);
    await fake.client.payInvoice(row.stripeInvoiceId);
    await prisma.invoice.update({
      where: { id: row.id },
      data: { stripeInvoiceStatus: "paid" },
    });
    fake.services.clearTraffic();

    const result = await retry(seeded.campaign.campaignId);

    expect(result).toEqual({
      serverError: "Campaign already has an invoice",
    });
    expect(fake.services.requests()).toEqual([]);
  });

  it("mirrors a draft row that Stripe already finalized, and neither finalizes nor sends it again", async () => {
    const seeded = await failedFinalize();
    const invoice = stripeInvoice(seeded.draft.id);
    invoice.status = "open";
    invoice.finalized_at = Math.floor(Date.now() / 1000);
    invoice.sent_at = invoice.finalized_at;
    fake.services.clearTraffic();

    const result = await retry(seeded.campaign.campaignId);

    expect(result).toEqual({
      serverError: "Campaign already has an invoice",
    });
    expect(await invoiceRows(seeded.campaign.campaignId)).toEqual([
      expect.objectContaining({
        stripeInvoiceId: seeded.draft.id,
        stripeInvoiceStatus: "open",
      }),
    ]);
    expect(fake.services.requests().map((request) => request.route)).toEqual([
      STRIPE_ROUTES.getInvoice,
    ]);
  });
});

describe("invariant: a Stripe failure leaves the database unchanged", () => {
  it("stores no invoice when Stripe refuses the draft on a retry", async () => {
    const seeded = await activeCampaignWithoutInvoice();
    const before = await campaignState(seeded.campaign.campaignId);
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });

    const result = await retry(seeded.campaign.campaignId);

    expect(result?.serverError).toBeDefined();
    expect(createInvoiceRequests()).toEqual([
      expect.objectContaining({ injectedFailure: true }),
    ]);
    expect(await campaignState(seeded.campaign.campaignId)).toEqual(before);
  });

  it("stores no replacement when Stripe refuses to finalize it", async () => {
    const scenario = await releasedThenVoided();
    const before = await campaignState(scenario.campaign.campaignId);
    await fake.client.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 400 });

    const result = await replace(scenario.campaign.campaignId);

    expect(result?.serverError).toBeDefined();
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([
      expect.objectContaining({ injectedFailure: true }),
    ]);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(before);
  });
});
