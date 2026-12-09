import { beforeEach, describe, expect, it, vi } from "vitest";
import { asCents } from "@/lib/money";

vi.mock("./db", () => ({
  findSelfBilledInvoiceByPayoutId: vi.fn(),
  createSelfBilledInvoice: vi.fn(),
  updateSelfBilledInvoice: vi.fn(),
}));

vi.mock("./stripe", () => ({
  createBuyerInvoiceItem: vi.fn(),
  createDraftSelfBilledInvoice: vi.fn(),
  finalizeSelfBilledInvoice: vi.fn(),
  paySelfBilledInvoiceOutOfBand: vi.fn(),
}));

vi.mock("@/lib/nl-vat-tax-rate", () => ({
  ensureNlVatTaxRate: vi.fn(),
}));

vi.mock("@/lib/logger");

import { resolve } from "@/test/helpers";
import {
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
  updateSelfBilledInvoice,
} from "./db";
import { issueSelfBilledInvoice } from "./issue";
import {
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

function draftRow(stripeInvoiceId: string, id = "sbi_1") {
  return {
    id,
    payoutId: "po_1",
    stripeInvoiceId,
    stripeAccountId: "acct_1",
    stripeInvoiceStatus: "draft",
  };
}

function baseInput() {
  return {
    payout: { id: "po_1" },
    campaign: { id: "cmp_1", referenceId: "REF-1", name: "Spring Drop" },
    creator: {
      id: "cr_1",
      stripeAccountId: "acct_1",
      taxIdTypes: [],
      taxCountry: null,
    },
    lineItem: {
      description: "Reel post",
      amountCents: asCents(50_000),
      currency: "EUR",
    },
    buyerCustomerId: "cus_buyer_1",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("issueSelfBilledInvoice", () => {
  it("skips the pay step when finalize returns a paid invoice (zero-amount auto-pay)", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, {
      id: "in_zero",
    });
    resolve(finalizeSelfBilledInvoice, {
      id: "in_zero",
      status: "paid",
      number: "EFA-002",
      amount_due: 0,
      currency: "eur",
      hosted_invoice_url: "https://stripe/host-zero",
      invoice_pdf: "https://stripe/pdf-zero",
      status_transitions: { paid_at: 1_700_000_000 },
    });
    resolve(createSelfBilledInvoice, draftRow("in_zero", "sbi_zero"));

    await issueSelfBilledInvoice({
      ...baseInput(),
      lineItem: {
        description: "Free post",
        amountCents: asCents(0),
        currency: "EUR",
      },
    });

    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(updateSelfBilledInvoice).toHaveBeenCalledWith(
      "sbi_zero",
      expect.objectContaining({
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 0,
        stripeInvoiceHostedUrl: "https://stripe/host-zero",
      }),
    );
  });

  it("throws if Stripe returns an invoice without an id", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, {
      id: undefined,
    });

    await expect(issueSelfBilledInvoice(baseInput())).rejects.toThrow(/no id/i);
    expect(finalizeSelfBilledInvoice).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).not.toHaveBeenCalled();
  });
});
