import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AdminInvoiceDetailPage from "@/app/admin/invoices/[id]/page";
import { getInvoiceById } from "@/features/invoices/db";
import { getPayoutsByCampaignId } from "@/features/payouts/db";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  product,
  type RenderedState,
  refusedOffers,
  renderState,
  renderStates,
  type ServerRefusal,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/components/ui/dropdown-menu", () => import("@/test/open-menu-stub"));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/features/invoices/sync", () => ({
  syncInvoiceFromStripeQuietly: vi.fn(async () => null),
}));
vi.mock("@/features/invoices/db", async (original) => ({
  ...(await original<typeof import("@/features/invoices/db")>()),
  getInvoiceById: vi.fn(),
}));
vi.mock("@/features/payouts/db", async (original) => ({
  ...(await original<typeof import("@/features/payouts/db")>()),
  getPayoutsByCampaignId: vi.fn(),
}));

type Invoice = NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>;
type PayoutRow = Awaited<ReturnType<typeof getPayoutsByCampaignId>>[number];

const axes = {
  invoice: [
    "draft",
    "open",
    "overdue",
    "paid",
    "refunded",
    "void",
    "uncollectible",
  ],
  vat: [false, true],
  lineItems: [1, 3],
  payouts: ["none", "pending", "someReleased", "allReleased"],
} as const;

type Facts = ReturnType<typeof product<typeof axes>>[number];

function reachable(f: Facts): boolean {
  if (f.invoice === "draft") return f.payouts === "none";
  if (f.payouts === "none") return f.invoice === "void";
  if (f.payouts === "allReleased")
    return f.invoice === "paid" || f.invoice === "refunded";
  return true;
}

const day = new Date("2026-11-02T10:00:00Z");
const now = new Date("2026-12-15T09:00:00Z");
const id = (n: number, prefix = "64") =>
  `${prefix}${String(n).padStart(22, "0")}`;

function invoice(f: Facts): Invoice {
  const finalized = f.invoice !== "draft";
  const paid = f.invoice === "paid" || f.invoice === "refunded";
  const status =
    f.invoice === "overdue" || f.invoice === "refunded"
      ? f.invoice === "overdue"
        ? "open"
        : "paid"
      : f.invoice;
  const lines = Array.from({ length: f.lineItems }, (_, i) => ({
    id: id(i + 1, "6d"),
    description: `Sponsored video ${i + 1}`,
    amount: 120_000,
    creator: {
      id: id(i + 1, "6a"),
      organization: { name: `Creator ${i + 1}` },
      taxIdTypes: [],
      taxCountry: "DE",
    },
  }));
  const net = 120_000 * f.lineItems + 40_000;
  const tax = f.vat ? Math.round(net * 0.21) : 0;
  return {
    id: id(1, "6f"),
    stripeInvoiceId: "in_fake_1",
    createdAt: day,
    updatedAt: day,
    brandId: id(1, "6e"),
    campaignId: id(1, "6c"),
    currency: "eur",
    stripeInvoiceNumber: finalized ? "INV-0001" : null,
    stripeInvoiceStatus: status,
    stripeInvoiceAmountDue: net + tax,
    stripeInvoiceAmountPaid: paid ? net + tax : 0,
    stripeInvoiceTax: f.vat ? tax : null,
    stripeInvoiceCurrency: "eur",
    stripeInvoicePaidAt: paid ? day : null,
    stripeInvoiceVoidedAt: f.invoice === "void" ? day : null,
    stripeInvoiceDueDate: finalized
      ? new Date(
          now.getTime() + (f.invoice === "overdue" ? -5 : 20) * 86_400_000,
        )
      : null,
    stripeInvoiceFinalizedAt: finalized ? day : null,
    stripeInvoiceHostedUrl: finalized ? "https://example.test/inv" : null,
    stripeInvoicePdf: finalized ? "https://example.test/inv.pdf" : null,
    stripeInvoiceDescription: null,
    fundsAvailableAt: paid ? day : null,
    amountRefunded: f.invoice === "refunded" ? 50_000 : 0,
    amountCredited: 0,
    brand: {
      id: id(1, "6e"),
      organizationId: id(2, "6e"),
      organization: { name: "Northwind Labs", slug: "northwind" },
    },
    campaign: {
      id: id(1, "6c"),
      name: "Spring Launch",
      platformFeeAmount: 40_000,
      lineItems: lines,
    },
  };
}

function payouts(f: Facts): PayoutRow[] {
  if (f.payouts === "none") return [];
  return Array.from({ length: f.lineItems }, (_, i) => {
    const released =
      f.payouts === "allReleased" || (f.payouts === "someReleased" && i === 0);
    return {
      id: id(i + 1, "6b"),
      stripeTransferId: released ? `tr_fake_${i}` : null,
      createdAt: day,
      updatedAt: day,
      currency: "eur",
      campaignId: id(1, "6c"),
      lineItemId: id(i + 1, "6d"),
      stripeTransferAmount: released ? 120_000 : null,
      stripeTransferCurrency: released ? "eur" : null,
      stripeTransferCreatedAt: released ? day : null,
      transferAmountReversed: null,
      transferReversedAt: null,
      creatorCurrencyAmount: released ? 120_000 : null,
      creatorCurrency: released ? "eur" : null,
      vatTreatmentOverride: null,
      selfBillingStatus: released ? "issued" : "pending",
      selfBillingStartedAt: null,
      transferRefusals: null,
      transferAttemptedAt: released ? day : null,
      transferKeyUsedAt: released ? day : null,
      campaign: {
        id: id(1, "6c"),
        name: "Spring Launch",
        brand: {
          id: id(1, "6e"),
          organization: { name: "Northwind Labs", slug: "northwind" },
        },
      },
      lineItem: {
        id: id(i + 1, "6d"),
        description: `Sponsored video ${i + 1}`,
        amount: 120_000,
        deliverable: { status: released ? "approved" : "pending" },
        creator: {
          id: id(i + 1, "6a"),
          stripeAccountId: "acct_fake",
          organization: { name: `Creator ${i + 1}`, slug: `c${i}` },
        },
      },
      selfBilledInvoice: null,
    };
  });
}

const label = (f: Facts) =>
  `inv:${f.invoice} ${f.vat ? "vat" : "no-vat"} lines:${f.lineItems} payouts:${f.payouts}`;

async function render(f: Facts) {
  resolve(getInvoiceById, invoice(f));
  resolve(getPayoutsByCampaignId, payouts(f));
  const element = await AdminInvoiceDetailPage({
    params: Promise.resolve({ id: id(1, "6f") }),
  });
  return renderState(label(f), f, element);
}

const voidable = (f: Facts) =>
  ["open", "overdue", "uncollectible"].includes(f.invoice)
    ? null
    : `the invoice is ${f.invoice}`;

const refusals: ServerRefusal<Facts>[] = [
  { action: "Void invoice", refuses: voidable },
];

let states: RenderedState<Facts>[] = [];

describe("admin invoice page over every reachable state", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    states = await renderStates(product(axes).filter(reachable), render);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await shootStates("admin-invoice", states, {
      key: (s) => `${s.facts.payouts}|${s.facts.invoice}|${s.facts.vat}`,
    });
  });

  it("offers no action the server refuses, and marks an overdue invoice", () => {
    expect(
      checkStates(states, {
        refusals,
        rules: [
          (s, text) =>
            s.facts.invoice === "overdue" && !text.includes("Overdue since")
              ? "overdue without the overdue line"
              : null,
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1116: offers no Void invoice once a payout of the campaign was released", () => {
    expect(
      refusedOffers(states, [
        {
          action: "Void invoice",
          refuses: (f) =>
            voidable(f) ??
            (f.payouts === "someReleased" || f.payouts === "allReleased"
              ? "a creator payout was already released"
              : null),
        },
      ]),
    ).toEqual([]);
  });
});
