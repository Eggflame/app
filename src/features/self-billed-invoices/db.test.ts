import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  type CreateSelfBilledInvoiceInput,
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
  sumInvoiceTax,
  updateSelfBilledInvoice,
} from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("findSelfBilledInvoiceByPayoutId", () => {
  it("looks the row up by its unique payoutId", async () => {
    resolve(db.selfBilledInvoice.findUnique, {
      id: "sbi_1",
    });

    expect(await findSelfBilledInvoiceByPayoutId("po_1")).toEqual({
      id: "sbi_1",
    });
    expect(db.selfBilledInvoice.findUnique).toHaveBeenCalledWith({
      where: { payoutId: "po_1" },
    });
  });

  it("returns null when no invoice exists for the payout", async () => {
    resolve(db.selfBilledInvoice.findUnique, null);
    expect(await findSelfBilledInvoiceByPayoutId("po_missing")).toBeNull();
  });
});

describe("createSelfBilledInvoice", () => {
  it("persists the full mirror row and returns it", async () => {
    const input: CreateSelfBilledInvoiceInput = {
      stripeInvoiceId: "in_1",
      stripeAccountId: "acct_1",
      payoutId: "po_1",
      campaignId: "cmp_1",
      creatorId: "cr_1",
      stripeInvoiceNumber: "EFA-001",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmount: 50_000,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceHostedUrl: "https://stripe/host",
      stripeInvoicePdf: "https://stripe/pdf",
      stripeInvoicePaidAt: new Date("2026-06-01T00:00:00.000Z"),
      stripeInvoiceTax: 10_500,
    };
    resolve(db.selfBilledInvoice.create, {
      id: "sbi_1",
      ...input,
    });

    const result = await createSelfBilledInvoice(input);

    expect(db.selfBilledInvoice.create).toHaveBeenCalledWith({ data: input });
    expect(result).toEqual({ id: "sbi_1", ...input });
  });

  it("propagates unique-constraint errors from Prisma", async () => {
    vi.mocked(db.selfBilledInvoice.create).mockRejectedValue(
      new Error("Unique constraint failed on payoutId"),
    );

    await expect(
      createSelfBilledInvoice({
        stripeInvoiceId: "in_1",
        stripeAccountId: "acct_1",
        payoutId: "po_1",
        campaignId: "cmp_1",
        creatorId: "cr_1",
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: null,
        stripeInvoiceAmount: null,
        stripeInvoiceCurrency: null,
        stripeInvoiceHostedUrl: null,
        stripeInvoicePdf: null,
        stripeInvoicePaidAt: null,
        stripeInvoiceTax: null,
      }),
    ).rejects.toThrow("Unique constraint failed on payoutId");
  });
});

describe("sumInvoiceTax", () => {
  it("sums every total_taxes amount", () => {
    expect(
      sumInvoiceTax({
        total_taxes: [
          { amount: 7_000 },
          { amount: 3_500 },
        ] as unknown as Stripe.Invoice["total_taxes"],
      }),
    ).toBe(10_500);
  });

  it("is null when there are no taxes", () => {
    expect(sumInvoiceTax({ total_taxes: [] })).toBeNull();
    expect(sumInvoiceTax({ total_taxes: null })).toBeNull();
  });
});

describe("updateSelfBilledInvoice", () => {
  it("writes the Stripe mirror fields on the row by id", async () => {
    const fields = {
      stripeInvoiceNumber: "EFA-001",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmount: 50_000,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceHostedUrl: "https://stripe/host",
      stripeInvoicePdf: "https://stripe/pdf",
      stripeInvoicePaidAt: new Date("2026-06-01T00:00:00.000Z"),
      stripeInvoiceTax: 10_500,
    };
    resolve(db.selfBilledInvoice.update, { id: "sbi_1", ...fields });

    const result = await updateSelfBilledInvoice("sbi_1", fields);

    expect(db.selfBilledInvoice.update).toHaveBeenCalledWith({
      where: { id: "sbi_1" },
      data: fields,
    });
    expect(result).toEqual({ id: "sbi_1", ...fields });
  });
});
