import { addDays } from "date-fns";
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

vi.mock("@/features/campaigns/activate", () => ({
  activateCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/cancel", () => ({
  cancelCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/draft-invoice", () => ({
  ensureDraftInvoice: vi.fn(),
  deleteDraftInvoicesForCampaign: vi.fn(),
  isStripeDraftInvoiceError: vi.fn(() => false),
}));

vi.mock("@/features/invoices/stripe", () => ({
  getStripeInvoice: vi.fn(),
  voidStripeInvoice: vi.fn(),
}));

vi.mock("@/features/campaigns/status", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/campaigns/status")>();
  return { ...actual, canTransition: vi.fn(actual.canTransition) };
});

import {
  adminCreateCampaignAction,
  adminDeleteCampaignAction,
  adminTransitionCampaignStatusAction,
  adminUpdateCampaignAction,
} from "@/features/campaigns/actions/admin-campaign";
import { activateCampaign } from "@/features/campaigns/activate";
import { cancelCampaign } from "@/features/campaigns/cancel";
import {
  deleteDraftInvoicesForCampaign,
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { canTransition } from "@/features/campaigns/status";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import {
  getStripeInvoice,
  voidStripeInvoice,
} from "@/features/invoices/stripe";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-07-28T09:00:00.000Z");
const ARCHIVED_AT = new Date("2026-07-01T09:00:00.000Z");
const LOCKED_CAMPAIGN_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

const invoiceStub = { id: "inv_1", stripeInvoiceId: "in_1" };

function createdCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    name: "Spring Drop",
    status: "draft",
    brandId: "brd_1",
    currency: "EUR",
    lineItems: [],
    ...overrides,
  };
}

/** Shape returned by `getBrandForDraftInvoice`, widened with `paymentTerms`
 * so it also satisfies `getBrandPaymentSettings` since both go through the
 * same mocked `db.brand.findUnique`. */
function draftInvoiceBrand(overrides: Record<string, unknown> = {}) {
  return {
    id: "brd_1",
    stripeCustomerId: "cus_1",
    billingAddress: null,
    currency: "EUR",
    paymentTerms: 45,
    ...overrides,
  };
}

function existingDraftCampaign(overrides: Record<string, unknown> = {}) {
  return {
    id: "cmp_1",
    brandId: "brd_1",
    status: "draft",
    name: "Spring Drop",
    referenceId: "REF-1",
    currency: "EUR",
    platformFeeAmount: 0,
    paymentTermsDays: null,
    brand: {
      stripeCustomerId: "cus_1",
      billingAddress: null,
      paymentTerms: 45,
    },
    lineItems: [],
    ...overrides,
  };
}

describe("adminCreateCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(db.brand.findUniqueOrThrow, {
      currency: "EUR",
    });
    resolve(db.brand.findUnique, draftInvoiceBrand());
    resolve(db.campaign.create, createdCampaign());
    resolve(db.campaign.findUnique, createdCampaign());
    resolve(ensureDraftInvoice, { kind: "synced", invoice: invoiceStub });
    resolve(deleteDraftInvoicesForCampaign, undefined);
    resolve(activateCampaign, {
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    });
    resolve(db.campaign.delete, {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a plain draft without touching activation", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "draft",
    });

    expect(redirect).toHaveBeenCalledWith("/admin/campaigns/cmp_1");
    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Spring Drop",
          status: "draft",
          brandId: "brd_1",
          currency: "EUR",
        }),
      }),
    );
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(db.brand.findUnique).toHaveBeenCalled();
    expect(ensureDraftInvoice).toHaveBeenCalledOnce();
  });

  it("creates as draft first even when the requested status is active", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "draft" }),
      }),
    );
    const createOrder = vi.mocked(db.campaign.create).mock
      .invocationCallOrder[0];
    const activateOrder =
      vi.mocked(activateCampaign).mock.invocationCallOrder[0];
    expect(createOrder).toBeLessThan(activateOrder);
  });

  it("derives dueDate from the brand's payment terms", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 45),
    });
  });

  it("derives dueDate from the campaign's payment terms over the brand's", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
      paymentTermsDays: 7,
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentTermsDays: 7 }),
      }),
    );
    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 7),
    });
  });

  it("falls back to 30-day terms when the payment-settings row is missing", async () => {
    vi.mocked(db.brand.findUnique)
      .mockResolvedValueOnce(draftInvoiceBrand() as never)
      .mockResolvedValueOnce(null as never);

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("falls back to 30-day terms when paymentTerms is null", async () => {
    vi.mocked(db.brand.findUnique)
      .mockResolvedValueOnce(draftInvoiceBrand() as never)
      .mockResolvedValueOnce({ paymentTerms: null } as never);

    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("redirects to the campaign after activating it", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(activateCampaign).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/admin/campaigns/cmp_1");
  });

  it("deletes the freshly created campaign when activation fails", async () => {
    resolve(activateCampaign, {
      kind: "failed",
      reason: "Creator is not verified",
    });

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      status: "active",
    });

    expect(result).toEqual({ serverError: "Creator is not verified" });
    expect(redirect).not.toHaveBeenCalled();
    expect(deleteDraftInvoicesForCampaign).toHaveBeenCalledWith("cmp_1");
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
    });
    const deleteInvoiceOrder = vi.mocked(deleteDraftInvoicesForCampaign).mock
      .invocationCallOrder[0];
    const deleteCampaignOrder = vi.mocked(db.campaign.delete).mock
      .invocationCallOrder[0];
    expect(deleteInvoiceOrder).toBeLessThan(deleteCampaignOrder);
  });

  describe("rolling back after the invoice was finalized", () => {
    beforeEach(() => {
      resolve(activateCampaign, {
        kind: "failed",
        reason: "Payout seeding failed",
      });
      resolve(db.invoice.findFirst, {
        id: "inv_1",
        stripeInvoiceId: "in_1",
        stripeInvoiceStatus: "open",
      });
      resolve(getStripeInvoice, { id: "in_1", status: "open" });
      resolve(voidStripeInvoice, { id: "in_1", status: "void" });
      resolve(db.invoice.delete, {});
    });

    it("voids the open invoice with a stable key before deleting the campaign", async () => {
      const result = await adminCreateCampaignAction({
        brandId: "brd_1",
        name: "Spring Drop",
        status: "active",
      });

      expect(result).toEqual({ serverError: "Payout seeding failed" });
      expect(voidStripeInvoice).toHaveBeenCalledWith(
        "in_1",
        "invoice-inv_1-create-and-activate-rollback-void",
      );
      expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
      expect(db.invoice.delete).toHaveBeenCalledWith({
        where: { id: "inv_1" },
      });
      expect(db.campaign.delete).toHaveBeenCalledWith({
        where: { id: "cmp_1" },
      });
      const voidOrder =
        vi.mocked(voidStripeInvoice).mock.invocationCallOrder[0];
      const deleteRowOrder = vi.mocked(db.invoice.delete).mock
        .invocationCallOrder[0];
      const deleteCampaignOrder = vi.mocked(db.campaign.delete).mock
        .invocationCallOrder[0];
      expect(voidOrder).toBeLessThan(deleteRowOrder);
      expect(deleteRowOrder).toBeLessThan(deleteCampaignOrder);
    });

    it("keeps the draft delete path when the Stripe invoice is still a draft", async () => {
      resolve(getStripeInvoice, { id: "in_1", status: "draft" });

      await adminCreateCampaignAction({
        brandId: "brd_1",
        name: "Spring Drop",
        status: "active",
      });

      expect(voidStripeInvoice).not.toHaveBeenCalled();
      expect(deleteDraftInvoicesForCampaign).toHaveBeenCalledWith("cmp_1");
      expect(db.campaign.delete).toHaveBeenCalled();
    });
  });

  it("converts line items and the platform fee to cents on create", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      platformFeeAmount: 12.5,
      lineItems: [{ amount: 100, creatorId: "crt_1", description: "Reel" }],
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platformFeeAmount: 1250,
          lineItems: {
            create: [
              {
                description: "Reel",
                amount: 10_000,
                creatorId: "crt_1",
                deliverable: { create: { description: "" } },
              },
            ],
          },
        }),
      }),
    );
  });

  it("recomputes the platform fee from the percentage and the line items", async () => {
    await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      platformFeeAmount: 0,
      platformFeePercent: 25,
      lineItems: [
        { amount: 100, creatorId: "crt_1", description: "Reel" },
        { amount: 50.1, creatorId: "crt_2", description: "Story" },
      ],
    });

    expect(db.campaign.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platformFeeAmount: 3_753,
          platformFeePercent: 25,
        }),
      }),
    );
  });

  it("rejects a blank name before any database call", async () => {
    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.campaign.create).not.toHaveBeenCalled();
    expect(db.brand.findUnique).not.toHaveBeenCalled();
  });

  it("gates creation on the brand having a Stripe customer", async () => {
    resolve(db.brand.findUnique, draftInvoiceBrand({ stripeCustomerId: null }));

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
    });

    expect(result).toEqual({
      serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(db.campaign.create).not.toHaveBeenCalled();
  });

  it("gates creation when the brand row is missing entirely", async () => {
    resolve(db.brand.findUnique, null);

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
    });

    expect(result).toEqual({
      serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(db.campaign.create).not.toHaveBeenCalled();
  });

  it("rolls back the freshly created campaign when ensureDraftInvoice reports a failure", async () => {
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
    });

    expect(result).toEqual({
      serverError: "Total amount must be greater than 0",
    });
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
    });
    expect(activateCampaign).not.toHaveBeenCalled();
  });

  it("rolls back and maps the message when ensureDraftInvoice throws a Stripe error", async () => {
    vi.mocked(ensureDraftInvoice).mockRejectedValue(
      new Error("Stripe could not save the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
    });

    expect(result).toEqual({
      serverError: "Stripe could not save the draft invoice: Stripe is down",
    });
    expect(db.campaign.delete).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
    });
  });
});

describe("adminUpdateCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.$transaction, []);
    resolve(
      db.campaign.findUniqueOrThrow,
      createdCampaign({ name: "Renamed" }),
    );
    resolve(ensureDraftInvoice, { kind: "synced", invoice: invoiceStub });
    resolve(deleteDraftInvoicesForCampaign, undefined);
    resolve(db.creator.findMany, []);
  });

  it("maps not_found to a Campaign not found error", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("refuses a draft save while activation holds a fresh claim, before touching Stripe", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        activationStartedAt: new Date(NOW.getTime() - 60_000),
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });
    vi.useRealTimers();

    expect(result).toEqual({
      serverError: "This campaign is being activated. Try again in a moment.",
    });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps locked to the void-the-invoice error", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({ status: "active" }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { referenceId: "PO-9" },
    });

    expect(result).toEqual({
      serverError:
        "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.",
    });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it.each([
    ["a name change", "cancelled", { name: "Renamed" }],
    ["a brief change", "cancelled", { brief: "New brief" }],
    ["a name change", "archived", { name: "Renamed" }],
    ["a line item change", "archived", { lineItems: [] }],
  ])(
    "rejects %s on a %s campaign and writes nothing",
    async (_change, state, data) => {
      resolve(
        db.campaign.findUnique,
        existingDraftCampaign(
          state === "cancelled"
            ? { status: "cancelled" }
            : { status: "active", archivedAt: ARCHIVED_AT },
        ),
      );

      const result = await adminUpdateCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
        data,
      });

      expect(result).toEqual({ serverError: LOCKED_CAMPAIGN_MESSAGE });
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(ensureDraftInvoice).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["cancelled", { status: "cancelled" }],
    ["archived", { status: "completed", archivedAt: ARCHIVED_AT }],
  ])(
    "saves the internal notes on a %s campaign, even when unchanged fields are resent",
    async (_state, campaign) => {
      resolve(
        db.campaign.findUnique,
        existingDraftCampaign({ ...campaign, brief: "Old brief" }),
      );

      const result = await adminUpdateCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
        data: {
          name: "Spring Drop",
          brief: "Old brief",
          internalNotes: "New notes",
        },
      });

      expect(result).toHaveProperty("data");
      expect(db.campaign.update).toHaveBeenCalledWith({
        where: { id: "cmp_1" },
        data: {
          name: "Spring Drop",
          brief: "Old brief",
          internalNotes: "New notes",
        },
      });
    },
  );

  it("rejects an invalid target date on create and edit", async () => {
    const created = await adminCreateCampaignAction({
      brandId: "brd_1",
      name: "Spring Drop",
      targetDate: "08-10-2026",
    });
    const updated = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { targetDate: "08-10-2026" },
    });

    expect(created).toHaveProperty("validationErrors");
    expect(updated).toHaveProperty("validationErrors");
    expect(db.campaign.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["cancelled", { status: "cancelled" }],
    ["archived", { status: "completed", archivedAt: ARCHIVED_AT }],
  ])(
    "saves the internal notes on a %s campaign when its unchanged target date is resent",
    async (_state, campaign) => {
      resolve(
        db.campaign.findUnique,
        existingDraftCampaign({
          ...campaign,
          targetDate: new Date("2026-11-01T00:00:00.000Z"),
        }),
      );

      const result = await adminUpdateCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
        data: {
          internalNotes: "New notes",
          targetDate: "2026-11-01",
        },
      });

      expect(result).toHaveProperty("data");
      expect(db.campaign.update).toHaveBeenCalled();
    },
  );

  it("rejects a target date change on a cancelled campaign", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        status: "cancelled",
        targetDate: new Date("2026-11-01T00:00:00.000Z"),
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { internalNotes: "New notes", targetDate: "2026-12-05" },
    });

    expect(result).toEqual({ serverError: LOCKED_CAMPAIGN_MESSAGE });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("returns the updated campaign on the updated branch, syncing Stripe first", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({ data: createdCampaign({ name: "Renamed" }) });
    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Renamed" }),
    );
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { name: "Renamed" },
    });
    const ensureOrder =
      vi.mocked(ensureDraftInvoice).mock.invocationCallOrder[0];
    const updateOrder = vi.mocked(db.campaign.update).mock
      .invocationCallOrder[0];
    expect(ensureOrder).toBeLessThan(updateOrder);
  });

  it("allows editing name on a locked campaign because it is not a locked field", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({ status: "active" }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toHaveProperty("data");
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("does not call Stripe when only the brief or internal notes change", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { brief: "New brief" },
    });

    expect(result).toHaveProperty("data");
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { brief: "New brief" },
    });
  });

  it("does not call Stripe when the full form state carries unchanged invoice values", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        referenceId: null,
        platformFeeAmount: 1_500,
        lineItems: [
          { id: "li_1", amount: 10_000, creatorId: "crt_1", creator: {} },
          { id: "li_2", amount: 5_000, creatorId: "crt_2", creator: {} },
        ],
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        name: "Spring Drop",
        referenceId: "",
        brief: "Edited brief",
        internalNotes: "Edited notes",
        platformFeeAmount: 15,
        lineItems: [
          { id: "li_2", creatorId: "crt_2", amount: 50, description: "Short" },
          { id: "li_1", creatorId: "crt_1", amount: 100, description: "Reel" },
        ],
      },
    });

    expect(result).toHaveProperty("data");
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
  });

  it("does not call Stripe when the submitted terms match the brand's terms", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Spring Drop", paymentTermsDays: 45 },
    });

    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });

  it("syncs Stripe with the new terms when the payment terms change", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Spring Drop", paymentTermsDays: 14 },
    });

    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ paymentTermsDays: 14 }),
    );
  });

  it("syncs Stripe when a line item amount changes inside the full form state", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        lineItems: [
          { id: "li_1", amount: 10_000, creatorId: "crt_1", creator: {} },
        ],
      }),
    );
    resolve(db.creator.findMany, [
      { id: "crt_1", taxIdTypes: [], taxCountry: "DE" },
    ]);

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        name: "Spring Drop",
        referenceId: "REF-1",
        platformFeeAmount: 0,
        lineItems: [{ id: "li_1", creatorId: "crt_1", amount: 120 }],
      },
    });

    expect(ensureDraftInvoice).toHaveBeenCalledTimes(1);
  });

  it("saves and invoices the fee computed from the percentage, not the submitted amount", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        platformFeeAmount: 0,
        lineItems: [
          { id: "li_1", amount: 10_000, creatorId: "crt_1", creator: {} },
        ],
      }),
    );
    resolve(db.creator.findMany, [
      { id: "crt_1", taxIdTypes: [], taxCountry: "DE" },
    ]);

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        name: "Spring Drop",
        referenceId: "REF-1",
        platformFeeAmount: 1,
        platformFeePercent: 25,
        lineItems: [{ id: "li_1", creatorId: "crt_1", amount: 400 }],
      },
    });

    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ platformFeeAmount: 10_000 }),
    );
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: expect.objectContaining({
        platformFeeAmount: 10_000,
        platformFeePercent: 25,
      }),
    });
  });

  it("recomputes the fee from the stored percentage when only line items are sent", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        platformFeeAmount: 2_500,
        platformFeePercent: 25,
        lineItems: [
          { id: "li_1", amount: 10_000, creatorId: "crt_1", creator: {} },
        ],
      }),
    );
    resolve(db.creator.findMany, [
      { id: "crt_1", taxIdTypes: [], taxCountry: "DE" },
    ]);

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        lineItems: [{ id: "li_1", creatorId: "crt_1", amount: 400 }],
      },
    });

    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ platformFeeAmount: 10_000 }),
    );
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: expect.objectContaining({ platformFeeAmount: 10_000 }),
    });
  });

  it("rebuilds the line item snapshot with creator VAT fields before syncing", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(db.creator.findMany, [
      { id: "crt_1", taxIdTypes: ["EU_VAT"], taxCountry: "NL" },
    ]);

    await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        lineItems: [{ creatorId: "crt_1", amount: 100, description: "Reel" }],
      },
    });

    expect(db.creator.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["crt_1"] } },
      select: { id: true, taxIdTypes: true, taxCountry: true },
    });
    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        lineItems: [
          {
            amount: 10_000,
            creatorId: "crt_1",
            creator: { taxIdTypes: ["EU_VAT"], taxCountry: "NL" },
          },
        ],
      }),
    );
  });

  it("rejects a line item referencing an unknown creator, before touching Stripe", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(db.creator.findMany, []);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: {
        lineItems: [{ creatorId: "crt_missing", amount: 100 }],
      },
    });

    expect(result).toEqual({ serverError: "Creator crt_missing not found" });
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(db.campaign.update).not.toHaveBeenCalled();
  });

  it("surfaces the reason when ensureDraftInvoice reports a failure, without writing anything", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(ensureDraftInvoice, {
      kind: "failed",
      reason: "Total amount must be greater than 0",
    });

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({
      serverError: "Total amount must be greater than 0",
    });
    expect(db.campaign.update).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps a thrown Stripe error during sync to the campaign's own error message", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    vi.mocked(ensureDraftInvoice).mockRejectedValue(
      new Error("Stripe could not save the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
      data: { name: "Renamed" },
    });

    expect(result).toEqual({
      serverError: "Stripe could not save the draft invoice: Stripe is down",
    });
    expect(db.campaign.update).not.toHaveBeenCalled();
  });

  it("moves a draft campaign to another brand, deleting the old Stripe draft before creating the new one", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(
      db.brand.findUnique,
      draftInvoiceBrand({
        id: "brd_2",
        stripeCustomerId: "cus_2",
        currency: "USD",
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toHaveProperty("data");
    expect(deleteDraftInvoicesForCampaign).toHaveBeenCalledWith("cmp_1");
    expect(ensureDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ brandId: "brd_2", currency: "USD" }),
    );
    expect(db.campaign.update).toHaveBeenCalledWith({
      where: { id: "cmp_1" },
      data: { brandId: "brd_2", currency: "USD" },
    });

    const deleteOrder = vi.mocked(deleteDraftInvoicesForCampaign).mock
      .invocationCallOrder[0];
    const ensureOrder =
      vi.mocked(ensureDraftInvoice).mock.invocationCallOrder[0];
    const updateOrder = vi.mocked(db.campaign.update).mock
      .invocationCallOrder[0];
    expect(deleteOrder).toBeLessThan(ensureOrder);
    expect(ensureOrder).toBeLessThan(updateOrder);
  });

  it("a brand switch over the limit keeps the existing Stripe draft", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({
        lineItems: [
          {
            amount: 90_000_000,
            creatorId: "cre_1",
            creator: { taxIdTypes: [], taxCountry: null },
          },
        ],
      }),
    );
    resolve(
      db.brand.findUnique,
      draftInvoiceBrand({
        id: "brd_2",
        stripeCustomerId: "cus_2",
        billingAddress: { country: "NL" },
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toEqual({
      serverError: "Invoice total can be at most 999,999.99",
    });
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(db.campaign.update).not.toHaveBeenCalled();
  });

  it("gates a brand switch on the new brand having a Stripe customer, before any Stripe call", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(
      db.brand.findUnique,
      draftInvoiceBrand({
        id: "brd_2",
        stripeCustomerId: null,
        currency: "USD",
      }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toEqual({
      serverError: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("maps brand_locked to a draft-only error on a non-draft campaign, without touching Stripe", async () => {
    resolve(
      db.campaign.findUnique,
      existingDraftCampaign({ status: "active" }),
    );

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_2",
      data: {},
    });

    expect(result).toEqual({
      serverError: "Brand can only be changed while the campaign is a draft.",
    });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
  });

  it("maps brand_not_found to a Brand not found error", async () => {
    resolve(db.campaign.findUnique, existingDraftCampaign());
    resolve(db.brand.findUnique, null);

    const result = await adminUpdateCampaignAction({
      id: "cmp_1",
      brandId: "brd_missing",
      data: {},
    });

    expect(result).toEqual({ serverError: "Brand not found" });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });
});

describe("adminDeleteCampaignAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.campaign.delete, {});
    resolve(deleteDraftInvoicesForCampaign, undefined);
    resolve(db.payout.count, 0);
  });

  it.each([
    [1, "This campaign has 1 payout and cannot be deleted."],
    [2, "This campaign has 2 payouts and cannot be deleted."],
  ])(
    "refuses a draft campaign with %i payouts and changes nothing",
    async (count, message) => {
      resolve(db.campaign.findUnique, {
        id: "cmp_1",
        brandId: "brd_1",
        status: "draft",
      });
      resolve(db.payout.count, count);

      const result = await adminDeleteCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
      });

      expect(result).toEqual({ serverError: message });
      expect(db.payout.count).toHaveBeenCalledWith({
        where: { campaignId: "cmp_1" },
      });
      expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
      expect(db.invoice.deleteMany).not.toHaveBeenCalled();
      expect(db.campaign.delete).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
    expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
  });

  it("rejects a campaign owned by another brand", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_other",
      status: "draft",
    });

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it.each(["active", "completed", "cancelled"])(
    "refuses to delete a %s campaign",
    async (status) => {
      resolve(db.campaign.findUnique, {
        id: "cmp_1",
        brandId: "brd_1",
        status,
      });

      const result = await adminDeleteCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
      });

      expect(result).toEqual({
        serverError:
          "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
      });
      expect(db.campaign.delete).not.toHaveBeenCalled();
      expect(deleteDraftInvoicesForCampaign).not.toHaveBeenCalled();
    },
  );

  it("deletes a draft campaign and returns the deleted row", async () => {
    const existing = { id: "cmp_1", brandId: "brd_1", status: "draft" };
    resolve(db.campaign.findUnique, existing);
    resolve(db.campaign.findFirst, existing);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ data: existing });
    expect(db.payout.count).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
    });
    expect(db.campaign.delete).toHaveBeenCalledWith({ where: { id: "cmp_1" } });
  });

  it("deletes the Stripe draft and invoices before deleting the campaign row, in order", async () => {
    const existing = { id: "cmp_1", brandId: "brd_1", status: "draft" };
    resolve(db.campaign.findUnique, existing);
    resolve(db.campaign.findFirst, existing);
    resolve(db.invoice.deleteMany, { count: 0 });

    await adminDeleteCampaignAction({ id: "cmp_1", brandId: "brd_1" });

    expect(deleteDraftInvoicesForCampaign).toHaveBeenCalledWith("cmp_1");
    expect(db.invoice.deleteMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
    });

    const deleteDraftOrder = vi.mocked(deleteDraftInvoicesForCampaign).mock
      .invocationCallOrder[0];
    const deleteInvoicesOrder = vi.mocked(db.invoice.deleteMany).mock
      .invocationCallOrder[0];
    const deleteCampaignOrder = vi.mocked(db.campaign.delete).mock
      .invocationCallOrder[0];
    expect(deleteDraftOrder).toBeLessThan(deleteInvoicesOrder);
    expect(deleteInvoicesOrder).toBeLessThan(deleteCampaignOrder);
  });

  it("leaves the campaign in place when the Stripe draft delete fails", async () => {
    const existing = { id: "cmp_1", brandId: "brd_1", status: "draft" };
    resolve(db.campaign.findUnique, existing);
    resolve(db.campaign.findFirst, existing);
    vi.mocked(deleteDraftInvoicesForCampaign).mockRejectedValue(
      new Error("Stripe could not delete the draft invoice: Stripe is down"),
    );
    vi.mocked(isStripeDraftInvoiceError).mockReturnValue(true);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({
      serverError: "Stripe could not delete the draft invoice: Stripe is down",
    });
    expect(db.invoice.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("errors when the scoped delete finds nothing (race)", async () => {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      brandId: "brd_1",
      status: "draft",
    });
    resolve(db.campaign.findFirst, null);

    const result = await adminDeleteCampaignAction({
      id: "cmp_1",
      brandId: "brd_1",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });
});

describe("adminTransitionCampaignStatusAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(activateCampaign, {
      kind: "activated",
      campaign: createdCampaign({ status: "active" }),
      invoice: { id: "inv_1" },
    });
    resolve(cancelCampaign, { kind: "cancelled" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setCampaign(
    status: string,
    brand: Record<string, unknown> = {
      paymentTerms: 45,
    },
    paymentTermsDays: number | null = null,
  ) {
    resolve(db.campaign.findUnique, {
      id: "cmp_1",
      status,
      paymentTermsDays,
      brand,
    });
  }

  it("rejects a missing campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(result).toEqual({ serverError: "Campaign not found" });
    expect(activateCampaign).not.toHaveBeenCalled();
  });

  it.each([
    ["draft", "cancelled"],
    ["draft", "completed"],
    ["active", "active"],
    ["active", "completed"],
    ["completed", "cancelled"],
    ["cancelled", "active"],
  ])("refuses the illegal %s -> %s transition", async (from, to) => {
    setCampaign(from);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: to as "active" | "cancelled" | "completed" | "draft",
    });

    expect(result).toEqual({
      serverError: `Cannot transition campaign from "${from}" to "${to}"`,
    });
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("routes active to activateCampaign with a brand-derived dueDate", async () => {
    setCampaign("draft");

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 45),
    });
    expect(result).toMatchObject({ data: { status: "active" } });
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("derives dueDate from the campaign's own payment terms when set", async () => {
    setCampaign("draft", { paymentTerms: 45 }, 10);

    await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 10),
    });
  });

  it("defaults to 30-day terms when the brand has no paymentTerms", async () => {
    setCampaign("draft", { paymentTerms: null });

    await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(activateCampaign).toHaveBeenCalledWith("cmp_1", {
      dueDate: addDays(NOW, 30),
    });
  });

  it("surfaces an activation failure without deleting the campaign", async () => {
    setCampaign("draft");
    resolve(activateCampaign, {
      kind: "failed",
      reason: "Brand has no Stripe customer",
    });

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "active",
    });

    expect(result).toEqual({ serverError: "Brand has no Stripe customer" });
    expect(db.campaign.delete).not.toHaveBeenCalled();
  });

  it("routes cancelled to cancelCampaign and re-reads the campaign", async () => {
    setCampaign("active");

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "cancelled",
    });

    expect(cancelCampaign).toHaveBeenCalledWith("cmp_1");
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(db.campaign.findUnique).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ data: { id: "cmp_1" } });
  });

  it("surfaces a cancellation failure", async () => {
    setCampaign("active");
    resolve(cancelCampaign, {
      kind: "failed",
      reason: "Invoice has already been paid",
    });

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "cancelled",
    });

    expect(result).toEqual({ serverError: "Invoice has already been paid" });
    expect(db.campaign.findUnique).toHaveBeenCalledTimes(1);
  });

  it("throws for a target that is neither active nor cancelled", async () => {
    setCampaign("draft");
    vi.mocked(canTransition).mockReturnValueOnce(true);

    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "completed",
    });

    expect(result).toEqual({
      serverError: 'Cannot transition campaign to "completed"',
    });
    expect(activateCampaign).not.toHaveBeenCalled();
    expect(cancelCampaign).not.toHaveBeenCalled();
  });

  it("rejects an unknown status at the schema boundary", async () => {
    const result = await adminTransitionCampaignStatusAction({
      campaignId: "cmp_1",
      newStatus: "archived" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.campaign.findUnique).not.toHaveBeenCalled();
  });
});

describe("amount limit", () => {
  it("an amount above the limit is rejected by the server action", async () => {
    const over = [
      { lineItems: [{ creatorId: "cre_1", amount: 1_000_000 }] },
      { platformFeeAmount: 1_000_000 },
    ];
    for (const data of over) {
      const created = await adminCreateCampaignAction({
        brandId: "brd_1",
        name: "Spring Drop",
        ...data,
      });
      const updated = await adminUpdateCampaignAction({
        id: "cmp_1",
        brandId: "brd_1",
        data,
      });
      expect(created?.validationErrors).toBeDefined();
      expect(updated?.validationErrors).toBeDefined();
    }
    expect(db.campaign.create).not.toHaveBeenCalled();
    expect(db.campaign.update).not.toHaveBeenCalled();
    expect(ensureDraftInvoice).not.toHaveBeenCalled();
  });
});
