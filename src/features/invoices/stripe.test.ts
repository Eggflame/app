import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

import { stripe } from "@/lib/stripe";
import {
  createStripeDraftInvoice,
  createStripeInvoice,
  deleteStripeDraftInvoice,
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
  syncStripeDraftInvoice,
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

function lineWithItem(invoiceItemId: string) {
  return { parent: { invoice_item_details: { invoice_item: invoiceItemId } } };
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

describe("createStripeDraftInvoice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stripe.invoices.create).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "draft" }) as never,
    );
    vi.mocked(stripe.invoiceItems.create).mockResolvedValue({} as never);
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", status: "draft" }) as never,
    );
  });

  const spec = {
    stripeCustomerId: "cus_1",
    currency: "EUR",
    description: "Spring Drop",
    amountCents: 50_000,
    reference: null as string | null,
  };

  it("creates a send_invoice draft with no due date and no idempotency options", async () => {
    await createStripeDraftInvoice(spec);

    expect(stripe.invoices.create).toHaveBeenCalledWith({
      customer: "cus_1",
      currency: "eur",
      collection_method: "send_invoice",
      auto_advance: false,
      pending_invoice_items_behavior: "exclude",
    });
  });

  it("creates the mirroring invoice item and retrieves the fresh invoice", async () => {
    await createStripeDraftInvoice(spec);

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith({
      customer: "cus_1",
      invoice: "in_1",
      amount: 50_000,
      currency: "eur",
      description: "Spring Drop",
    });
    expect(stripe.invoices.retrieve).toHaveBeenCalledWith("in_1");
  });

  it("attaches the reference as a custom field", async () => {
    await createStripeDraftInvoice({ ...spec, reference: "REF-1" });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        custom_fields: [{ name: "Reference Number", value: "REF-1" }],
      }),
    );
  });

  it("omits custom_fields when the reference is null", async () => {
    await createStripeDraftInvoice(spec);

    const [params] = vi.mocked(stripe.invoices.create).mock.calls[0];
    expect(params).not.toHaveProperty("custom_fields");
  });

  it("applies the given tax rate", async () => {
    await createStripeDraftInvoice({ ...spec, taxRateId: "txr_nl_vat" });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({ default_tax_rates: ["txr_nl_vat"] }),
    );
  });

  it("omits default_tax_rates when no tax rate is given", async () => {
    await createStripeDraftInvoice(spec);

    const [params] = vi.mocked(stripe.invoices.create).mock.calls[0];
    expect(params).not.toHaveProperty("default_tax_rates");
  });
});

describe("syncStripeDraftInvoice", () => {
  const spec = {
    stripeCustomerId: "cus_1",
    currency: "EUR",
    description: "Spring Drop",
    amountCents: 75_000,
    reference: null as string | null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stripe.invoiceItems.create).mockResolvedValue({} as never);
    vi.mocked(stripe.invoiceItems.update).mockResolvedValue({} as never);
    vi.mocked(stripe.invoiceItems.del).mockResolvedValue({} as never);
    vi.mocked(stripe.invoices.update).mockResolvedValue(
      buildInvoice({ id: "in_1" }) as never,
    );
  });

  it("creates an item when the invoice has none yet", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", lines: { data: [] } }) as never,
    );

    await syncStripeDraftInvoice("in_1", spec);

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith({
      customer: "cus_1",
      invoice: "in_1",
      amount: 75_000,
      currency: "eur",
      description: "Spring Drop",
    });
    expect(stripe.invoiceItems.update).not.toHaveBeenCalled();
    expect(stripe.invoiceItems.del).not.toHaveBeenCalled();
  });

  it("updates the sole existing item in place", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({
        id: "in_1",
        lines: { data: [lineWithItem("ii_1")] },
      }) as never,
    );

    await syncStripeDraftInvoice("in_1", spec);

    expect(stripe.invoiceItems.update).toHaveBeenCalledWith("ii_1", {
      amount: 75_000,
      description: "Spring Drop",
    });
    expect(stripe.invoiceItems.create).not.toHaveBeenCalled();
    expect(stripe.invoiceItems.del).not.toHaveBeenCalled();
  });

  it("deletes every extra item beyond the first", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({
        id: "in_1",
        lines: {
          data: [
            lineWithItem("ii_1"),
            lineWithItem("ii_2"),
            lineWithItem("ii_3"),
          ],
        },
      }) as never,
    );

    await syncStripeDraftInvoice("in_1", spec);

    expect(stripe.invoiceItems.update).toHaveBeenCalledWith(
      "ii_1",
      expect.objectContaining({ amount: 75_000 }),
    );
    expect(stripe.invoiceItems.del).toHaveBeenNthCalledWith(1, "ii_2");
    expect(stripe.invoiceItems.del).toHaveBeenNthCalledWith(2, "ii_3");
  });

  it("runs the item calls before the invoice update", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({
        id: "in_1",
        lines: { data: [lineWithItem("ii_1")] },
      }) as never,
    );

    await syncStripeDraftInvoice("in_1", spec);

    const updateItemOrder = vi.mocked(stripe.invoiceItems.update).mock
      .invocationCallOrder[0];
    const updateInvoiceOrder = vi.mocked(stripe.invoices.update).mock
      .invocationCallOrder[0];
    expect(updateItemOrder).toBeLessThan(updateInvoiceOrder);
  });

  it("clears custom_fields and default_tax_rates when there is no reference or tax rate", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", lines: { data: [] } }) as never,
    );

    await syncStripeDraftInvoice("in_1", spec);

    expect(stripe.invoices.update).toHaveBeenCalledWith("in_1", {
      custom_fields: "",
      default_tax_rates: "",
    });
  });

  it("sets custom_fields and default_tax_rates when a reference and tax rate are given", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      buildInvoice({ id: "in_1", lines: { data: [] } }) as never,
    );

    await syncStripeDraftInvoice("in_1", {
      ...spec,
      reference: "REF-9",
      taxRateId: "txr_nl_vat",
    });

    expect(stripe.invoices.update).toHaveBeenCalledWith("in_1", {
      custom_fields: [{ name: "Reference Number", value: "REF-9" }],
      default_tax_rates: ["txr_nl_vat"],
    });
  });
});

describe("deleteStripeDraftInvoice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes the invoice by id", async () => {
    vi.mocked(stripe.invoices.del).mockResolvedValue({} as never);

    await deleteStripeDraftInvoice("in_1");

    expect(stripe.invoices.del).toHaveBeenCalledWith("in_1");
  });

  it("swallows a resource_missing error", async () => {
    vi.mocked(stripe.invoices.del).mockRejectedValue({
      type: "StripeInvalidRequestError",
      code: "resource_missing",
      message: "No such invoice",
    });

    await expect(deleteStripeDraftInvoice("in_1")).resolves.toBeUndefined();
  });

  it("rethrows a Stripe error that is not resource_missing", async () => {
    const error = {
      type: "StripeInvalidRequestError",
      code: "invoice_not_editable",
      message: "Invoice cannot be deleted",
    };
    vi.mocked(stripe.invoices.del).mockRejectedValue(error);

    await expect(deleteStripeDraftInvoice("in_1")).rejects.toBe(error);
  });

  it("rethrows a non-Stripe error", async () => {
    const error = new Error("network down");
    vi.mocked(stripe.invoices.del).mockRejectedValue(error);

    await expect(deleteStripeDraftInvoice("in_1")).rejects.toBe(error);
  });
});
