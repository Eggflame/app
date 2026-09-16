import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

import { stripe } from "@/lib/stripe";
import {
  createStripeInvoice,
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
} from "./stripe";

function buildInvoice(overrides: Record<string, unknown>): Stripe.Invoice {
  return {
    number: null,
    status: "open",
    amount_due: 12_345,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: null,
    hosted_invoice_url: null,
    invoice_pdf: null,
    lines: { data: [] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

describe("extractStripeInvoiceFields", () => {
  it("maps every field from a fully populated invoice", () => {
    const out = extractStripeInvoiceFields(
      buildInvoice({
        number: "FAKE-1234",
        status: "paid",
        amount_due: 500_000,
        amount_paid: 500_000,
        currency: "usd",
        status_transitions: { paid_at: 1_700_000_000, voided_at: null },
        due_date: 1_700_086_400,
        hosted_invoice_url: "https://invoice.stripe.com/i/abc",
        invoice_pdf: "https://invoice.stripe.com/i/abc.pdf",
        lines: { data: [{ description: "Campaign: Summer launch" }] },
      }),
    );

    expect(out).toEqual({
      stripeInvoiceNumber: "FAKE-1234",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountDue: 500_000,
      stripeInvoiceAmountPaid: 500_000,
      stripeInvoiceCurrency: "usd",
      stripeInvoicePaidAt: new Date(1_700_000_000_000),
      stripeInvoiceVoidedAt: null,
      stripeInvoiceDueDate: new Date(1_700_086_400_000),
      stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
      stripeInvoicePdf: "https://invoice.stripe.com/i/abc.pdf",
      stripeInvoiceDescription: "Campaign: Summer launch",
      stripeInvoiceTax: 0,
    });
  });

  it("returns exactly the twelve mirror columns", () => {
    expect(
      Object.keys(extractStripeInvoiceFields(buildInvoice({}))).sort(),
    ).toEqual(
      [
        "stripeInvoiceNumber",
        "stripeInvoiceAmountDue",
        "stripeInvoiceAmountPaid",
        "stripeInvoiceCurrency",
        "stripeInvoiceDescription",
        "stripeInvoiceDueDate",
        "stripeInvoiceHostedUrl",
        "stripeInvoicePdf",
        "stripeInvoicePaidAt",
        "stripeInvoiceVoidedAt",
        "stripeInvoiceStatus",
        "stripeInvoiceTax",
      ].sort(),
    );
  });

  describe("stripeInvoiceTax", () => {
    it("sums total_taxes into cents", () => {
      expect(
        extractStripeInvoiceFields(
          buildInvoice({ total_taxes: [{ amount: 2_100 }] }),
        ).stripeInvoiceTax,
      ).toBe(2_100);
    });

    it("defaults to 0 when there are no taxes", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({})).stripeInvoiceTax,
      ).toBe(0);
    });
  });

  describe("number", () => {
    it("passes through a finalized invoice's number", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ number: "FAKE-abc123" }))
          .stripeInvoiceNumber,
      ).toBe("FAKE-abc123");
    });

    it("coalesces a null number (draft invoices) to null", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ number: null }))
          .stripeInvoiceNumber,
      ).toBeNull();
    });

    it("coalesces an undefined number to null", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ number: undefined }))
          .stripeInvoiceNumber,
      ).toBeNull();
    });
  });

  describe("status", () => {
    it.each([
      "draft",
      "open",
      "paid",
      "void",
      "uncollectible",
    ])("passes through %s", (status) => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ status })),
      ).toMatchObject({ stripeInvoiceStatus: status });
    });

    it("coalesces a null status to null", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ status: null }))
          .stripeInvoiceStatus,
      ).toBeNull();
    });

    it("coalesces an undefined status to null", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ status: undefined }))
          .stripeInvoiceStatus,
      ).toBeNull();
    });
  });

  describe("description from the first line item", () => {
    it("takes the first line's description when several lines exist", () => {
      expect(
        extractStripeInvoiceFields(
          buildInvoice({
            lines: {
              data: [{ description: "first" }, { description: "second" }],
            },
          }),
        ).stripeInvoiceDescription,
      ).toBe("first");
    });

    it("is null when lines.data is empty", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ lines: { data: [] } }))
          .stripeInvoiceDescription,
      ).toBeNull();
    });

    it("is null when lines is missing entirely", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ lines: undefined }))
          .stripeInvoiceDescription,
      ).toBeNull();
    });

    it("is null when lines.data is missing", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ lines: {} }))
          .stripeInvoiceDescription,
      ).toBeNull();
    });

    it("is null when the first line's description is null", () => {
      expect(
        extractStripeInvoiceFields(
          buildInvoice({ lines: { data: [{ description: null }] } }),
        ).stripeInvoiceDescription,
      ).toBeNull();
    });

    it("is null when the first line's description is undefined", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ lines: { data: [{}] } }))
          .stripeInvoiceDescription,
      ).toBeNull();
    });

    it("keeps an empty-string description as an empty string, not null", () => {
      expect(
        extractStripeInvoiceFields(
          buildInvoice({ lines: { data: [{ description: "" }] } }),
        ).stripeInvoiceDescription,
      ).toBe("");
    });
  });

  describe("epoch to Date conversion", () => {
    it("converts paid_at and due_date from Unix seconds", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({
          status_transitions: { paid_at: 1_609_459_200 },
          due_date: 1_612_137_600,
        }),
      );
      expect(out.stripeInvoicePaidAt?.toISOString()).toBe(
        "2021-01-01T00:00:00.000Z",
      );
      expect(out.stripeInvoiceDueDate?.toISOString()).toBe(
        "2021-02-01T00:00:00.000Z",
      );
    });

    it("converts epoch 0 to the Unix epoch Date rather than null", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ status_transitions: { paid_at: 0 }, due_date: 0 }),
      );
      expect(out.stripeInvoicePaidAt).toEqual(new Date(0));
      expect(out.stripeInvoiceDueDate).toEqual(new Date(0));
    });

    it("returns null for null timestamps", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ status_transitions: { paid_at: null }, due_date: null }),
      );
      expect(out.stripeInvoicePaidAt).toBeNull();
      expect(out.stripeInvoiceDueDate).toBeNull();
    });

    it("returns null for undefined timestamps", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ status_transitions: {}, due_date: undefined }),
      );
      expect(out.stripeInvoicePaidAt).toBeNull();
      expect(out.stripeInvoiceDueDate).toBeNull();
    });

    it("returns null for paid_at when status_transitions is missing", () => {
      expect(
        extractStripeInvoiceFields(
          buildInvoice({ status_transitions: undefined }),
        ).stripeInvoicePaidAt,
      ).toBeNull();
    });
  });

  describe("nullable url fields", () => {
    it("coalesces null urls to null", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ hosted_invoice_url: null, invoice_pdf: null }),
      );
      expect(out.stripeInvoiceHostedUrl).toBeNull();
      expect(out.stripeInvoicePdf).toBeNull();
    });

    it("coalesces undefined urls to null", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ hosted_invoice_url: undefined, invoice_pdf: undefined }),
      );
      expect(out.stripeInvoiceHostedUrl).toBeNull();
      expect(out.stripeInvoicePdf).toBeNull();
    });
  });

  describe("amounts and currency pass through uncoalesced", () => {
    it("keeps zero amounts as zero", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({ amount_due: 0, amount_paid: 0 }),
      );
      expect(out.stripeInvoiceAmountDue).toBe(0);
      expect(out.stripeInvoiceAmountPaid).toBe(0);
    });

    it("forwards the currency verbatim (Stripe sends it lowercased)", () => {
      expect(
        extractStripeInvoiceFields(buildInvoice({ currency: "gbp" }))
          .stripeInvoiceCurrency,
      ).toBe("gbp");
    });

    it("forwards undefined amounts as undefined (no ?? guard)", () => {
      const out = extractStripeInvoiceFields(
        buildInvoice({
          amount_due: undefined,
          amount_paid: undefined,
          currency: undefined,
        }),
      );
      expect(out.stripeInvoiceAmountDue).toBeUndefined();
      expect(out.stripeInvoiceAmountPaid).toBeUndefined();
      expect(out.stripeInvoiceCurrency).toBeUndefined();
    });
  });
});

describe("finalizeAndSendStripeInvoice", () => {
  const dueDate = new Date("2026-09-15T00:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stripe.invoices.update).mockResolvedValue(
      buildInvoice({ id: "in_1" }) as never,
    );
    vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
    vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
  });

  it("updates the due date before finalizing and sending", async () => {
    await finalizeAndSendStripeInvoice("in_1", dueDate, "idem");

    expect(stripe.invoices.update).toHaveBeenCalledWith(
      "in_1",
      { due_date: Math.floor(dueDate.getTime() / 1000) },
      { idempotencyKey: "idem-due-date" },
    );
    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledWith(
      "in_1",
      {},
      { idempotencyKey: "idem-finalize" },
    );
    expect(stripe.invoices.sendInvoice).toHaveBeenCalledWith(
      "in_1",
      {},
      { idempotencyKey: "idem-send" },
    );
  });

  it("updates the due date strictly before finalizing", async () => {
    await finalizeAndSendStripeInvoice("in_1", dueDate);

    const updateOrder = vi.mocked(stripe.invoices.update).mock
      .invocationCallOrder[0];
    const finalizeOrder = vi.mocked(stripe.invoices.finalizeInvoice).mock
      .invocationCallOrder[0];
    expect(updateOrder).toBeLessThan(finalizeOrder);
  });

  it("omits idempotency options when no key is given", async () => {
    await finalizeAndSendStripeInvoice("in_1", dueDate);

    expect(stripe.invoices.update).toHaveBeenCalledWith(
      "in_1",
      { due_date: Math.floor(dueDate.getTime() / 1000) },
      undefined,
    );
  });
});

describe("createStripeInvoice", () => {
  const dueDate = new Date("2026-10-01T00:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stripe.invoices.create).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "draft" }) as never,
    );
    vi.mocked(stripe.invoiceItems.create).mockResolvedValue({} as never);
    vi.mocked(stripe.invoices.update).mockResolvedValue(
      buildInvoice({ id: "in_1" }) as never,
    );
    vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
    vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "open" }) as never,
    );
  });

  it("re-applies the due date at finalize time on the non-draft path", async () => {
    await createStripeInvoice({
      stripeCustomerId: "cus_1",
      amountCents: 1000,
      currency: "eur",
      description: "Campaign",
      dueDate,
      idempotencyKey: "campaign-1",
    });

    expect(stripe.invoices.update).toHaveBeenCalledWith(
      "in_1",
      { due_date: Math.floor(dueDate.getTime() / 1000) },
      { idempotencyKey: "campaign-1-due-date" },
    );
  });

  it("applies the given tax rate to the invoice", async () => {
    await createStripeInvoice({
      stripeCustomerId: "cus_1",
      amountCents: 1000,
      currency: "eur",
      description: "Campaign",
      dueDate,
      taxRateId: "txr_nl_vat",
    });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({ default_tax_rates: ["txr_nl_vat"] }),
      undefined,
    );
  });

  it("omits default_tax_rates when no tax rate is given", async () => {
    await createStripeInvoice({
      stripeCustomerId: "cus_1",
      amountCents: 1000,
      currency: "eur",
      description: "Campaign",
      dueDate,
    });

    const [params] = vi.mocked(stripe.invoices.create).mock.calls[0];
    expect(params).not.toHaveProperty("default_tax_rates");
  });
});
