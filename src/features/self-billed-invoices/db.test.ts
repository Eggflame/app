import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  type CreateSelfBilledInvoiceInput,
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
  SelfBilledInvoiceExistsError,
  updateSelfBilledInvoice,
} from "./db";

const minimalInput: CreateSelfBilledInvoiceInput = {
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
};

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

  it("rethrows a unique-index violation when this payout has no invoice", async () => {
    const violation = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed on the constraint: `self_billed_invoice_stripeInvoiceId_key`",
      {
        code: "P2002",
        clientVersion: Prisma.prismaVersion.client,
        meta: { target: "self_billed_invoice_stripeInvoiceId_key" },
      },
    );
    vi.mocked(db.selfBilledInvoice.create).mockRejectedValue(violation);
    resolve(db.selfBilledInvoice.findUnique, null);

    await expect(createSelfBilledInvoice(minimalInput)).rejects.toBe(violation);
    expect(db.selfBilledInvoice.findUnique).toHaveBeenCalledWith({
      where: { payoutId: "po_1" },
    });
  });

  it("reports a payout that already has an invoice on a unique-index violation", async () => {
    resolve(db.selfBilledInvoice.findUnique, { id: "sbi_1", payoutId: "po_1" });
    vi.mocked(db.selfBilledInvoice.create).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed on the constraint: `self_billed_invoice_payoutId_key`",
        {
          code: "P2002",
          clientVersion: Prisma.prismaVersion.client,
          meta: { target: "self_billed_invoice_payoutId_key" },
        },
      ),
    );

    await expect(createSelfBilledInvoice(minimalInput)).rejects.toThrow(
      new SelfBilledInvoiceExistsError("po_1"),
    );
  });

  it("propagates other Prisma errors", async () => {
    vi.mocked(db.selfBilledInvoice.create).mockRejectedValue(
      new Error("Server selection timeout"),
    );

    await expect(createSelfBilledInvoice(minimalInput)).rejects.toThrow(
      "Server selection timeout",
    );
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
