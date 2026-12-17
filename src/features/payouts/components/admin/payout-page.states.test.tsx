import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AdminPayoutDetailPage from "@/app/admin/payouts/[id]/page";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { getPayoutById } from "@/features/payouts/db";
import {
  canReleaseBeforeInvoicePaid,
  releaseBlockers,
} from "@/features/payouts/eligibility";
import { asCents } from "@/lib/money";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  product,
  type RenderedState,
  refusedOffers,
  renderState,
  renderStates,
  type ServerRefusal,
  visibleText,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/lib/fx", () => ({
  convertBetweenCurrencies: vi.fn(async (cents: number) => cents),
}));
vi.mock("@/features/payouts/db", () => ({ getPayoutById: vi.fn() }));

type Payout = NonNullable<Awaited<ReturnType<typeof getPayoutById>>>;

const axes = {
  status: ["draft", "active", "completed", "cancelled"],
  archived: [false, true],
  invoice: ["draft", "open", "paid", "refunded", "void", "uncollectible"],
  deliverable: ["pending", "approved"],
  transfer: ["none", "attempted", "released", "partly", "reversed"],
  selfBilling: ["pending", "issued", "failed"],
  currency: ["eur", "gbp"],
  creatorCurrency: ["eur", "usd"],
} as const;

type Facts = ReturnType<typeof product<typeof axes>>[number];

const isReleased = (f: Facts) =>
  f.transfer === "released" ||
  f.transfer === "partly" ||
  f.transfer === "reversed";
const isLocked = (f: Facts) =>
  isCampaignLocked({
    status: f.status,
    archivedAt: f.archived ? day : null,
  });

function reachable(f: Facts): boolean {
  const released = isReleased(f);
  if (f.selfBilling !== "pending" && !released) return false;
  if (released && f.deliverable !== "approved") return false;
  if (released && f.invoice === "draft") return false;
  if (f.status === "draft") {
    return !f.archived && f.invoice === "draft" && f.transfer === "attempted";
  }
  if (f.invoice === "draft") return false;
  if (f.status === "completed") {
    return released && (f.invoice === "paid" || f.invoice === "refunded");
  }
  if (f.status === "cancelled") {
    return (
      f.transfer === "attempted" &&
      (f.invoice === "void" || f.invoice === "uncollectible")
    );
  }
  if (f.invoice === "void" || f.invoice === "uncollectible") {
    return released || f.transfer === "attempted";
  }
  if (f.invoice === "open" && released) return f.currency === "eur";
  return true;
}

const day = new Date("2026-11-02T10:00:00Z");
const payoutId = "64b000000000000000000001";

function payout(f: Facts): Payout {
  const released = isReleased(f);
  const paid = f.invoice === "paid" || f.invoice === "refunded";
  return {
    id: payoutId,
    stripeTransferId: released ? "tr_fake_1" : null,
    createdAt: day,
    updatedAt: day,
    currency: f.currency,
    campaignId: "64c000000000000000000001",
    lineItemId: "64d000000000000000000001",
    stripeTransferAmount: released ? 120_000 : null,
    stripeTransferCurrency: released ? "eur" : null,
    stripeTransferCreatedAt: released ? day : null,
    transferAmountReversed:
      f.transfer === "reversed"
        ? 120_000
        : f.transfer === "partly"
          ? 20_000
          : null,
    transferReversedAt:
      f.transfer === "partly" || f.transfer === "reversed" ? day : null,
    creatorCurrencyAmount: released ? 131_000 : null,
    creatorCurrency: released ? f.creatorCurrency : null,
    vatTreatmentOverride: null,
    selfBillingStatus: f.selfBilling,
    selfBillingStartedAt: null,
    transferRefusals: null,
    transferAttemptedAt: f.transfer === "none" ? null : day,
    transferKeyUsedAt: f.transfer === "none" ? null : day,
    campaign: {
      id: "64c000000000000000000001",
      name: "Spring Launch",
      status: f.status,
      archivedAt: f.archived ? day : null,
      currency: f.currency,
      platformFeeAmount: 40_000,
      brand: {
        id: "64e000000000000000000001",
        billingAddress: { country: "DE" },
        organization: { name: "Northwind Labs", slug: "northwind" },
      },
      lineItems: [
        {
          id: "64d000000000000000000001",
          amount: 120_000,
          creator: { taxIdTypes: [], taxCountry: "DE" },
        },
      ],
      invoices: [
        {
          id: "64f000000000000000000001",
          fundsAvailableAt: paid ? day : null,
          stripeInvoiceStatus: f.invoice === "refunded" ? "paid" : f.invoice,
          stripeInvoicePaidAt: paid ? day : null,
          stripeInvoiceAmountDue: 160_000,
          stripeInvoiceAmountPaid: paid ? 160_000 : 0,
          stripeInvoiceTax: 0,
          currency: f.currency,
          amountRefunded: f.invoice === "refunded" ? 50_000 : 0,
          amountCredited: 0,
        },
      ],
    },
    lineItem: {
      id: "64d000000000000000000001",
      description: "One sponsored video",
      amount: 120_000,
      deliverable: { status: f.deliverable },
      creator: {
        id: "64a000000000000000000001",
        organizationId: "64a000000000000000000002",
        stripeAccountId: "acct_fake_1",
        currency: f.creatorCurrency,
        organization: { name: "Elena Costa", slug: "elena" },
        taxIdTypes: [],
        taxCountry: "DE",
      },
    },
    selfBilledInvoice:
      f.selfBilling === "issued"
        ? {
            stripeInvoiceId: "in_fake_sbi",
            stripeInvoiceNumber: "SB-0001",
            stripeInvoiceStatus: "paid",
            stripeInvoiceHostedUrl: "https://example.test/sbi",
            stripeInvoicePdf: "https://example.test/sbi.pdf",
            stripeInvoicePaidAt: day,
            stripeInvoiceAmount: 120_000,
            stripeInvoiceCurrency: "eur",
            stripeInvoiceTax: 0,
          }
        : null,
  };
}

const label = (f: Facts) =>
  [
    f.status + (f.archived ? "+archived" : ""),
    `inv:${f.invoice}`,
    `del:${f.deliverable}`,
    `xfer:${f.transfer}`,
    `sbi:${f.selfBilling}`,
    f.currency,
    `creator:${f.creatorCurrency}`,
  ].join(" ");

async function render(f: Facts) {
  resolve(getPayoutById, payout(f));
  const element = await AdminPayoutDetailPage({
    params: Promise.resolve({ id: payoutId }),
  });
  return renderState(label(f), f, element);
}

function gate(f: Facts) {
  return {
    payout: { stripeTransferId: isReleased(f) ? "tr_fake_1" : null },
    invoice: {
      stripeInvoiceStatus: f.invoice === "refunded" ? "paid" : f.invoice,
      fundsAvailableAt: null,
      amountRefunded: asCents(f.invoice === "refunded" ? 50_000 : 0),
      amountCredited: asCents(0),
    },
    deliverable: { status: f.deliverable },
    lineItem: { amount: asCents(120_000) },
  };
}

const refusals: ServerRefusal<Facts>[] = [
  {
    action: /^Release (?!anyway)/,
    refuses: (f) =>
      isLocked(f)
        ? LOCKED_CAMPAIGN_MESSAGE
        : (releaseBlockers(gate(f))[0] ?? null),
  },
  {
    action: "Release anyway",
    refuses: (f) =>
      isLocked(f)
        ? LOCKED_CAMPAIGN_MESSAGE
        : canReleaseBeforeInvoicePaid({ ...gate(f), currency: f.currency })
          ? null
          : "the invoice is not open, or the currency is not held in Stripe",
  },
];

const linkTransfer: ServerRefusal<Facts> = {
  action: "Link",
  refuses: (f) => (isLocked(f) ? LOCKED_CAMPAIGN_MESSAGE : null),
};

let states: RenderedState<Facts>[] = [];

describe("admin payout page over every reachable state", () => {
  beforeAll(async () => {
    states = await renderStates(product(axes).filter(reachable), render);
  });
  afterAll(() => shootStates("admin-payout", states));

  it("offers no action the server refuses, and shows no release footer once released", () => {
    expect(
      checkStates(states, {
        refusals,
        rules: [
          (s) =>
            isReleased(s.facts) && s.html.includes('id="payout-release-status"')
              ? "release footer on a released payout"
              : null,
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1112: offers no Link a transfer form on a locked campaign", () => {
    expect(refusedOffers(states, [linkTransfer])).toEqual([]);
  });

  it.fails("#1113: a locked campaign's payout reads neither Awaiting payment nor Ready to release", () => {
    const misread = states.filter(
      (s) =>
        isLocked(s.facts) &&
        !isReleased(s.facts) &&
        /Awaiting payment|Ready to release/.test(
          visibleText(s.html).split("Spring Launch")[0],
        ),
    );
    expect(misread.map((s) => s.name)).toEqual([]);
  });
});
