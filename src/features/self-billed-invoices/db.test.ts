import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    selfBilledInvoice: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

import { db } from "@/lib/prisma";
import {
  type CreateSelfBilledInvoiceInput,
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
} from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("findSelfBilledInvoiceByPayoutId", () => {
  it("looks the row up by its unique payoutId", async () => {
    vi.mocked(db.selfBilledInvoice.findUnique).mockResolvedValue({
      id: "sbi_1",
    } as never);

    expect(await findSelfBilledInvoiceByPayoutId("po_1")).toEqual({
      id: "sbi_1",
    });
    expect(db.selfBilledInvoice.findUnique).toHaveBeenCalledWith({
      where: { payoutId: "po_1" },
    });
  });

  it("returns null when no invoice exists for the payout", async () => {
    vi.mocked(db.selfBilledInvoice.findUnique).mockResolvedValue(null as never);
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
    };
    vi.mocked(db.selfBilledInvoice.create).mockResolvedValue({
      id: "sbi_1",
      ...input,
    } as never);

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
      }),
    ).rejects.toThrow("Unique constraint failed on payoutId");
  });
});
