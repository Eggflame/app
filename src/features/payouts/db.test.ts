import { beforeEach, describe, expect, it, vi } from "vitest";
import { asCents } from "@/lib/money";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { reject, resolve } from "@/test/helpers";
import {
  claimPayoutTransfer,
  ensurePayoutRecords,
  getCampaignIdsWithAvailableFunds,
  getPayoutForRelease,
  getPendingPayoutsSummary,
  getReleasedTransferTotalCents,
  hasReleasedPayoutForCampaign,
  recordPayoutTransferAttempt,
  recordPayoutTransferRefusal,
  releasePayoutTransferClaim,
  toEnrichedPayout,
  toEnrichedPayouts,
  updatePayoutTransfer,
} from "./db";

type PayoutRow = Parameters<typeof toEnrichedPayout>[0];

const CREATED_AT = new Date("2026-04-01T08:00:00.000Z");
const TRANSFERRED_AT = new Date("2026-04-10T08:00:00.000Z");

function buildPayout(overrides: Record<string, unknown> = {}): PayoutRow {
  return {
    id: "po_1",
    stripeTransferId: "tr_1",
    stripeTransferAmount: 45_000,
    stripeTransferCurrency: "usd",
    stripeTransferCreatedAt: TRANSFERRED_AT,
    selfBillingStatus: "issued",
    createdAt: CREATED_AT,
    currency: "EUR",
    campaign: {
      id: "camp_1",
      name: "Spring",
      brand: {
        id: "brand_1",
        organization: { name: "Acme", slug: "acme" },
      },
    },
    lineItem: {
      id: "li_1",
      description: "One reel",
      amount: 50_000,
      deliverable: { status: "approved" },
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        organization: { name: "Ada Lovelace", slug: "ada" },
      },
    },
    selfBilledInvoice: {
      stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/sb",
      stripeInvoiceNumber: "SB-0001",
    },
    ...overrides,
  } as unknown as PayoutRow;
}

describe("toEnrichedPayout", () => {
  it("flattens a fully populated payout row", () => {
    expect(toEnrichedPayout(buildPayout())).toEqual({
      id: "po_1",
      stripeTransferId: "tr_1",
      selfBillingStatus: "issued",
      createdAt: CREATED_AT,
      campaign: { id: "camp_1", name: "Spring" },
      brand: { id: "brand_1", name: "Acme", slug: "acme" },
      creator: { id: "cr_1", name: "Ada Lovelace", slug: "ada" },
      lineItem: {
        id: "li_1",
        description: "One reel",
        amount: 50_000,
        deliverable: { status: "approved" },
      },
      transfer: {
        id: "tr_1",
        amount: 45_000,
        currency: "usd",
        created: TRANSFERRED_AT,
      },
      selfBilledInvoice: {
        hostedUrl: "https://invoice.stripe.com/i/sb",
        number: "SB-0001",
      },
    });
  });

  describe("creator is required", () => {
    it("throws when the line item has no creator", () => {
      expect(() =>
        toEnrichedPayout(
          buildPayout({
            lineItem: {
              id: "li_1",
              description: "d",
              amount: 1,
              deliverable: null,
              creator: null,
            },
          }),
        ),
      ).toThrow("Payout po_1 has no creator linked via line item");
    });

    it("throws when the line item itself is missing", () => {
      expect(() => toEnrichedPayout(buildPayout({ lineItem: null }))).toThrow(
        /has no creator linked via line item/,
      );
    });

    it("names the offending payout id in the error", () => {
      expect(() =>
        toEnrichedPayout(buildPayout({ id: "po_broken", lineItem: null })),
      ).toThrow(/po_broken/);
    });
  });

  describe("brand fallback", () => {
    it("falls back to empty identifiers when the campaign has no brand", () => {
      expect(
        toEnrichedPayout(
          buildPayout({ campaign: { id: "c", name: "n", brand: null } }),
        ).brand,
      ).toEqual({ id: "", name: "", slug: "" });
    });

    it("still resolves campaign and creator when the brand is missing", () => {
      const out = toEnrichedPayout(
        buildPayout({ campaign: { id: "c", name: "Nameless", brand: null } }),
      );
      expect(out.campaign).toEqual({ id: "c", name: "Nameless" });
      expect(out.creator.name).toBe("Ada Lovelace");
    });
  });

  describe("transfer requires both id and amount", () => {
    it("is null when there is no transfer id", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferId: null })).transfer,
      ).toBeNull();
    });

    it("is null when the transfer amount is null", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferAmount: null })).transfer,
      ).toBeNull();
    });

    it("is null when the transfer amount is undefined", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferAmount: undefined }))
          .transfer,
      ).toBeNull();
    });

    it("is non-null for a zero amount (!= null, not truthiness)", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferAmount: 0 })).transfer,
      ).toMatchObject({ id: "tr_1", amount: 0 });
    });

    it("is null when the transfer id is an empty string (truthiness check)", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferId: "" })).transfer,
      ).toBeNull();
    });

    it("falls back to the payout currency when the transfer currency is null", () => {
      expect(
        toEnrichedPayout(
          buildPayout({ stripeTransferCurrency: null, currency: "GBP" }),
        ).transfer?.currency,
      ).toBe("GBP");
    });

    it("prefers the transfer currency over the payout currency", () => {
      expect(
        toEnrichedPayout(
          buildPayout({ stripeTransferCurrency: "usd", currency: "EUR" }),
        ).transfer?.currency,
      ).toBe("usd");
    });

    it("falls back to the payout createdAt when the transfer date is null", () => {
      expect(
        toEnrichedPayout(buildPayout({ stripeTransferCreatedAt: null }))
          .transfer?.created,
      ).toEqual(CREATED_AT);
    });
  });

  describe("line item and deliverable", () => {
    it("coalesces a missing deliverable to null", () => {
      expect(
        toEnrichedPayout(
          buildPayout({
            lineItem: {
              id: "li_2",
              description: "d",
              amount: 10,
              deliverable: null,
              creator: {
                id: "cr_1",
                organization: { name: "Ada", slug: "ada" },
              },
            },
          }),
        ).lineItem,
      ).toEqual({
        id: "li_2",
        description: "d",
        amount: 10,
        deliverable: null,
      });
    });

    it("does not leak the creator or stripeAccountId into the line item", () => {
      const out = toEnrichedPayout(buildPayout());
      expect(Object.keys(out.lineItem ?? {}).sort()).toEqual([
        "amount",
        "deliverable",
        "description",
        "id",
      ]);
    });
  });

  describe("self-billed invoice", () => {
    it("is null when no self-billed invoice is linked", () => {
      expect(
        toEnrichedPayout(buildPayout({ selfBilledInvoice: null }))
          .selfBilledInvoice,
      ).toBeNull();
    });
  });

  it.each(["pending", "issued", "failed"] as const)(
    "forwards selfBillingStatus %s",
    (selfBillingStatus) => {
      expect(
        toEnrichedPayout(buildPayout({ selfBillingStatus })).selfBillingStatus,
      ).toBe(selfBillingStatus);
    },
  );
});

describe("toEnrichedPayouts", () => {
  it("throws for the whole batch when a single row has no creator", () => {
    expect(() =>
      toEnrichedPayouts([buildPayout(), buildPayout({ lineItem: null })]),
    ).toThrow(/has no creator linked via line item/);
  });
});

describe("getPendingPayoutsSummary", () => {
  it("skips cancelled and archived campaigns in the query", async () => {
    resolve(db.payout.findMany, []);

    await getPendingPayoutsSummary();

    expect(
      vi.mocked(db.payout.findMany).mock.calls[0][0]?.where?.campaign,
    ).toEqual({
      is: {
        status: { not: "cancelled" },
        OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
        invoices: { some: { stripeInvoiceStatus: "paid" } },
      },
    });
  });

  type SummaryRow = {
    currency?: string;
    amount?: number;
    taxIdTypes?: string[];
    taxCountry?: string;
    deliverable?: string;
    amountRefunded?: number | null;
    amountCredited?: number | null;
  };
  const summaryRow = ({
    currency = "eur",
    amount = 10_000,
    taxIdTypes = [],
    taxCountry = "DE",
    deliverable = "approved",
    amountRefunded = null,
    amountCredited = null,
  }: SummaryRow = {}) => ({
    currency,
    lineItem: {
      amount,
      deliverable: { status: deliverable },
      creator: { taxIdTypes, taxCountry },
    },
    campaign: {
      invoices: [
        {
          stripeInvoiceStatus: "paid",
          fundsAvailableAt: null,
          amountRefunded,
          amountCredited,
        },
      ],
    },
  });

  it("an approved payout on a paid, unadjusted invoice is counted at its gross amount", async () => {
    resolve(db.payout.findMany, [
      summaryRow({ amount: 100_000, taxIdTypes: ["eu_vat"], taxCountry: "NL" }),
      summaryRow({ amount: 40_000, taxCountry: "NL" }),
      summaryRow({ amount: 10_000, taxIdTypes: ["eu_vat"], taxCountry: "DE" }),
    ]);

    const summary = await getPendingPayoutsSummary();

    expect(summary).toMatchObject({
      count: 3,
      total: 171_000,
      currency: "EUR",
      totalsByCurrency: { EUR: 171_000 },
    });
  });

  it("reads the latest paid invoice of each campaign", async () => {
    resolve(db.payout.findMany, []);

    await getPendingPayoutsSummary();

    expect(
      vi.mocked(db.payout.findMany).mock.calls[0][0]?.select?.campaign,
    ).toMatchObject({
      select: {
        invoices: {
          where: { stripeInvoiceStatus: "paid" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
  });

  it.each([
    [
      "a blocked payout (refunded brand invoice)",
      summaryRow({ amountRefunded: 5_000 }),
    ],
    [
      "a blocked payout (credited brand invoice)",
      summaryRow({ amountCredited: 5_000 }),
    ],
    ["a payout that waits on sign-off", summaryRow({ deliverable: "pending" })],
    ["a payout with amount 0", summaryRow({ amount: 0 })],
  ])(
    "%s is not counted and not reserved in the balance chart",
    async (_, row) => {
      resolve(db.payout.findMany, [row, summaryRow({ amount: 20_000 })]);

      const summary = await getPendingPayoutsSummary();

      expect(summary).toMatchObject({
        count: 1,
        total: 20_000,
        totalsByCurrency: { EUR: 20_000 },
      });
    },
  );
});

describe("getCampaignIdsWithAvailableFunds", () => {
  it("sweeps only campaigns that are not cancelled or archived", async () => {
    resolve(db.payout.findMany, [
      { campaignId: "cmp_1" },
      { campaignId: "cmp_1" },
    ]);

    const ids = await getCampaignIdsWithAvailableFunds();

    expect(ids).toEqual(["cmp_1"]);
    const where = vi.mocked(db.payout.findMany).mock.lastCall?.[0]?.where;
    expect(where?.campaign).toEqual({
      is: {
        status: { not: "cancelled" },
        OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
        invoices: { some: { stripeInvoiceStatus: "paid" } },
      },
    });
  });
});

describe("getPayoutForRelease", () => {
  it("reads the paid invoice, not the latest one", async () => {
    resolve(db.payout.findUnique, null);

    await getPayoutForRelease("po_1");

    const args = vi.mocked(db.payout.findUnique).mock.lastCall?.[0];
    expect(args?.include?.campaign).toEqual({
      include: {
        invoices: {
          where: { stripeInvoiceStatus: "paid" },
          select: {
            stripeInvoiceStatus: true,
            fundsAvailableAt: true,
            amountRefunded: true,
            amountCredited: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
  });
});

describe("ensurePayoutRecords", () => {
  const uniqueViolation = Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.payout.updateMany, { count: 0 });
  });

  it("realigns the currency of pending payouts to the campaign snapshot", async () => {
    resolve(db.payout.findMany, [{ lineItemId: "li_1" }]);

    await ensurePayoutRecords({
      campaignId: "cmp_1",
      lineItemIds: ["li_1"],
      currency: "USD",
    });

    expect(db.payout.updateMany).toHaveBeenCalledWith({
      where: {
        campaignId: "cmp_1",
        lineItemId: { in: ["li_1"] },
        OR: [
          { stripeTransferId: null },
          { stripeTransferId: { isSet: false } },
        ],
        currency: { not: "USD" },
      },
      data: { currency: "USD" },
    });
    expect(db.payout.create).not.toHaveBeenCalled();
  });

  it("creates a payout only for line items without one", async () => {
    resolve(db.payout.findMany, [{ lineItemId: "li_1" }]);
    resolve(db.payout.create, {});

    const created = await ensurePayoutRecords({
      campaignId: "cmp_1",
      lineItemIds: ["li_1", "li_2"],
      currency: "USD",
    });

    expect(created).toBe(1);
    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: { lineItemId: { in: ["li_1", "li_2"] } },
      select: { lineItemId: true },
    });
    expect(db.payout.create).toHaveBeenCalledOnce();
    expect(db.payout.create).toHaveBeenCalledWith({
      data: { campaignId: "cmp_1", lineItemId: "li_2", currency: "USD" },
    });
  });

  it("reuses the payout a concurrent request created first", async () => {
    resolve(db.payout.findMany, []);
    reject(db.payout.create, uniqueViolation);
    resolve(db.payout.findFirst, { id: "po_winner", lineItemId: "li_1" });

    await expect(
      ensurePayoutRecords({
        campaignId: "cmp_1",
        lineItemIds: ["li_1"],
        currency: "EUR",
      }),
    ).resolves.toBe(0);
    expect(db.payout.findFirst).toHaveBeenCalledWith({
      where: { lineItemId: "li_1" },
    });
  });

  it("rethrows a unique violation when no payout exists for the line item", async () => {
    resolve(db.payout.findMany, []);
    reject(db.payout.create, uniqueViolation);
    resolve(db.payout.findFirst, null);

    await expect(
      ensurePayoutRecords({
        campaignId: "cmp_1",
        lineItemIds: ["li_1"],
        currency: "EUR",
      }),
    ).rejects.toBe(uniqueViolation);
  });

  it("rethrows any other database error", async () => {
    resolve(db.payout.findMany, []);
    reject(db.payout.create, new Error("DB down"));

    await expect(
      ensurePayoutRecords({
        campaignId: "cmp_1",
        lineItemIds: ["li_1"],
        currency: "EUR",
      }),
    ).rejects.toThrow("DB down");
    expect(db.payout.findFirst).not.toHaveBeenCalled();
  });
});

describe("recordPayoutTransferAttempt", () => {
  it("sets the time only while no attempt is recorded", async () => {
    resolve(db.payout.updateMany, { count: 1 });

    await recordPayoutTransferAttempt("po_1");

    expect(db.payout.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: "po_1",
        OR: [
          { transferAttemptedAt: null },
          { transferAttemptedAt: { isSet: false } },
        ],
      },
      data: { transferAttemptedAt: expect.any(Date) },
    });
  });
});

describe("recordPayoutTransferRefusal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.payout.updateMany, { count: 1 });
  });

  it("moves a payout with no stored count to one, matching null and unset", async () => {
    await recordPayoutTransferRefusal("po_1", 0);

    expect(db.payout.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: "po_1",
        OR: [
          { transferRefusals: null },
          { transferRefusals: { isSet: false } },
        ],
      },
      data: { transferRefusals: 1 },
    });
  });

  it("moves the count one step only from the value the release read", async () => {
    await recordPayoutTransferRefusal("po_1", 2);

    expect(db.payout.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "po_1", transferRefusals: 2 },
      data: { transferRefusals: 3 },
    });
  });
});

describe("claimPayoutTransfer", () => {
  const transferFields = {
    stripeTransferAmount: asCents(50_000),
    stripeTransferCurrency: "eur",
    stripeTransferCreatedAt: TRANSFERRED_AT,
  };
  const fxFields = {
    creatorCurrency: "eur",
    creatorCurrencyAmount: asCents(50_000),
  };
  const claim = () =>
    claimPayoutTransfer("po_1", "tr_1", transferFields, fxFields);

  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.payout.updateMany, { count: 1 });
  });

  it("writes the VAT treatment override in the same claim", async () => {
    await claimPayoutTransfer(
      "po_1",
      "tr_1",
      transferFields,
      fxFields,
      "nl_vat_inclusive",
    );

    expect(db.payout.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          stripeTransferId: "tr_1",
          ...transferFields,
          ...fxFields,
          vatTreatmentOverride: "nl_vat_inclusive",
        },
      }),
    );
  });

  it("rejects an override that is not a VAT treatment", async () => {
    await expect(
      claimPayoutTransfer(
        "po_1",
        "tr_1",
        transferFields,
        fxFields,
        "bogus" as never,
      ),
    ).rejects.toThrow(/VAT treatment/);
    expect(db.payout.updateMany).not.toHaveBeenCalled();
  });

  it("writes the transfer only while the payout has none", async () => {
    expect(await claim()).toBe(true);

    expect(db.payout.updateMany).toHaveBeenCalledTimes(1);
    expect(db.payout.updateMany).toHaveBeenCalledWith({
      where: {
        id: "po_1",
        OR: [
          { stripeTransferId: null },
          { stripeTransferId: { isSet: false } },
        ],
      },
      data: { stripeTransferId: "tr_1", ...transferFields, ...fxFields },
    });
  });

  it("refuses when another link wrote this payout first", async () => {
    resolve(db.payout.updateMany, { count: 0 });

    expect(await claim()).toBe(false);
    expect(db.payout.count).not.toHaveBeenCalled();
  });

  it("returns false without throwing when the database says another payout holds the transfer", async () => {
    reject(
      db.payout.updateMany,
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
    );

    expect(await claim()).toBe(false);
    expect(db.payout.count).not.toHaveBeenCalled();
  });

  it("rethrows any other database error", async () => {
    reject(db.payout.updateMany, new Error("connection lost"));

    await expect(claim()).rejects.toThrow("connection lost");
  });
});

describe("updatePayoutTransfer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns true after writing the transfer", async () => {
    resolve(db.payout.update, {});

    expect(await updatePayoutTransfer("po_1", "tr_1")).toBe(true);
  });

  it("returns false when another payout holds the transfer", async () => {
    reject(
      db.payout.update,
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
    );

    expect(await updatePayoutTransfer("po_1", "tr_1")).toBe(false);
  });
});

describe("releasePayoutTransferClaim", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clears the transfer, its settlement and the VAT override only while this payout holds it", async () => {
    resolve(db.payout.updateMany, { count: 1 });

    await releasePayoutTransferClaim("po_1", "tr_1");

    expect(db.payout.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "po_1", stripeTransferId: "tr_1" },
      data: {
        stripeTransferId: null,
        stripeTransferAmount: null,
        stripeTransferCurrency: null,
        stripeTransferCreatedAt: null,
        creatorCurrency: null,
        creatorCurrencyAmount: null,
        vatTreatmentOverride: null,
      },
    });
  });
});

describe("getReleasedTransferTotalCents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sums the released Transfers of the campaign in one currency, without this payout", async () => {
    resolve(db.payout.aggregate, { _sum: { stripeTransferAmount: 90_000 } });

    const total = await getReleasedTransferTotalCents({
      campaignId: "camp_1",
      currency: "EUR",
      excludePayoutId: "po_1",
    });

    expect(total).toBe(90_000);
    expect(db.payout.aggregate).toHaveBeenCalledExactlyOnceWith({
      where: {
        campaignId: "camp_1",
        id: { not: "po_1" },
        stripeTransferId: { not: null },
        stripeTransferCurrency: "eur",
      },
      _sum: { stripeTransferAmount: true },
    });
  });

  it("is zero when nothing was released", async () => {
    resolve(db.payout.aggregate, { _sum: { stripeTransferAmount: null } });

    expect(
      await getReleasedTransferTotalCents({
        campaignId: "camp_1",
        currency: "EUR",
        excludePayoutId: "po_1",
      }),
    ).toBe(0);
  });
});

describe("hasReleasedPayoutForCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function payoutWith(overrides: Record<string, unknown>) {
    return {
      stripeTransferId: "tr_1",
      stripeTransferAmount: 50_000,
      transferAmountReversed: null,
      ...overrides,
    };
  }

  it("is true for a payout with a live transfer", async () => {
    resolve(db.payout.findMany, [payoutWith({})]);

    expect(await hasReleasedPayoutForCampaign("cmp_1")).toBe(true);
    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
      select: {
        stripeTransferId: true,
        stripeTransferAmount: true,
        transferAmountReversed: true,
      },
    });
  });

  it("is true for a partly reversed transfer", async () => {
    resolve(db.payout.findMany, [
      payoutWith({ transferAmountReversed: 10_000 }),
    ]);

    expect(await hasReleasedPayoutForCampaign("cmp_1")).toBe(true);
  });

  it("ignores a fully reversed transfer", async () => {
    resolve(db.payout.findMany, [
      payoutWith({ transferAmountReversed: 50_000 }),
    ]);

    expect(await hasReleasedPayoutForCampaign("cmp_1")).toBe(false);
  });

  it("still sees a live transfer next to a fully reversed one", async () => {
    resolve(db.payout.findMany, [
      payoutWith({ transferAmountReversed: 50_000 }),
      payoutWith({ stripeTransferId: "tr_2" }),
    ]);

    expect(await hasReleasedPayoutForCampaign("cmp_1")).toBe(true);
  });

  it("is false when no payout has a transfer", async () => {
    resolve(db.payout.findMany, [
      payoutWith({ stripeTransferId: null, stripeTransferAmount: null }),
    ]);

    expect(await hasReleasedPayoutForCampaign("cmp_1")).toBe(false);
  });
});
