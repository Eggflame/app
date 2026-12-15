import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AdminPage from "@/app/admin/(home)/page";
import { getRecentCampaigns } from "@/features/campaigns/db";
import { getAllInvoices } from "@/features/invoices/db";
import { getPendingPayoutsSummary } from "@/features/payouts/db";
import { getStripeBalanceSummary } from "@/features/payouts/stripe";
import { parseMajor, toCents } from "@/lib/money";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  product,
  type RenderedState,
  renderState,
  renderStates,
  visibleText,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({
  requireAdmin: vi.fn(async () => ({
    user: { name: "Priya Raman", role: "admin" },
  })),
}));
vi.mock("@/lib/locale", () => ({
  getLocale: async () => "en-US",
  getTimeZone: async () => "Europe/Amsterdam",
}));
vi.mock("@/lib/fx", () => ({
  convertBetweenCurrencies: vi.fn(async (cents: number) =>
    Math.round(cents * 1.17),
  ),
}));
vi.mock("@/features/invoices/db", async (original) => ({
  ...(await original<typeof import("@/features/invoices/db")>()),
  getAllInvoices: vi.fn(),
}));
vi.mock("@/features/payouts/db", () => ({
  getPendingPayoutsSummary: vi.fn(),
}));
vi.mock("@/features/campaigns/db", () => ({ getRecentCampaigns: vi.fn() }));
vi.mock("@/features/payouts/stripe", () => ({
  getStripeBalanceSummary: vi.fn(),
}));

type InvoiceRow = Awaited<ReturnType<typeof getAllInvoices>>[number];
type Summary = Awaited<ReturnType<typeof getPendingPayoutsSummary>>;
type Balance = Awaited<ReturnType<typeof getStripeBalanceSummary>>;
type Recent = Awaited<ReturnType<typeof getRecentCampaigns>>;

const eur = (major: string) => toCents(parseMajor(major));

const invoiceSets = {
  none: [],
  draftsOnly: ["draft:eur", "draft:eur"],
  oneOpen: ["open:eur"],
  openAndDraft: ["open:eur", "draft:eur"],
  twoCurrencies: ["open:eur", "open:usd", "paid:eur"],
  paidOnly: ["paid:eur", "void:eur"],
} as const;

const pendingSets: Record<string, Record<string, string>> = {
  none: {},
  eur: { EUR: "3200" },
  gbpOnly: { GBP: "2000" },
  eurAndGbp: { EUR: "3200", GBP: "2000" },
};

const balances: Record<string, Balance> = {
  unavailable: null,
  empty: { available: {}, pending: {} },
  enough: {
    available: { EUR: eur("10000") },
    pending: { EUR: eur("1500") },
  },
  short: { available: { EUR: eur("1000") }, pending: { EUR: eur("4000") } },
};

const axes = {
  invoices: Object.keys(invoiceSets) as (keyof typeof invoiceSets)[],
  pending: Object.keys(pendingSets),
  balance: Object.keys(balances),
  recent: ["none", "some"],
} as const;

type Facts = ReturnType<typeof product<typeof axes>>[number];

const day = new Date("2026-12-01T10:00:00Z");
const id = (n: number, prefix: string) =>
  `${prefix}${String(n).padStart(22, "0")}`;

function invoiceRow(spec: string, n: number): InvoiceRow {
  const [status, currency] = spec.split(":");
  return {
    id: id(n, "6f"),
    stripeInvoiceId: `in_fake_${n}`,
    createdAt: day,
    updatedAt: day,
    brandId: id(1, "6e"),
    campaignId: id(n, "6c"),
    currency,
    stripeInvoiceNumber: status === "draft" ? null : `INV-000${n}`,
    stripeInvoiceStatus: status,
    stripeInvoiceAmountDue: 160_000,
    stripeInvoiceAmountPaid: status === "paid" ? 160_000 : 0,
    stripeInvoiceTax: null,
    stripeInvoiceCurrency: currency,
    stripeInvoicePaidAt: status === "paid" ? day : null,
    stripeInvoiceVoidedAt: null,
    stripeInvoiceDueDate: null,
    stripeInvoiceFinalizedAt: status === "draft" ? null : day,
    stripeInvoiceHostedUrl: null,
    stripeInvoicePdf: null,
    stripeInvoiceDescription: null,
    fundsAvailableAt: null,
    amountRefunded: 0,
    amountCredited: 0,
    brand: {
      id: id(1, "6e"),
      organizationId: id(2, "6e"),
      organization: { name: "Northwind Labs", slug: "northwind" },
    },
    campaign: {
      id: id(n, "6c"),
      name: `Campaign ${n}`,
      platformFeeAmount: 40_000,
      lineItems: [
        {
          id: id(n, "6d"),
          description: "Video",
          amount: 120_000,
          creator: {
            id: id(1, "6a"),
            organization: { name: "Elena Costa" },
            taxIdTypes: [],
            taxCountry: "DE",
          },
        },
      ],
    },
  };
}

function summary(set: Record<string, string>): Summary {
  const totals = Object.fromEntries(
    Object.entries(set).map(([c, major]) => [c, eur(major)]),
  );
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  return {
    count: entries.length * 2,
    total: entries[0]?.[1] ?? eur("0"),
    currency: entries[0]?.[0] ?? "EUR",
    otherCurrencies: Math.max(entries.length - 1, 0),
    totalsByCurrency: totals,
  };
}

const recent: Record<Facts["recent"], Recent> = {
  none: [],
  some: [
    {
      id: id(1, "6c"),
      name: "Spring Launch",
      status: "active",
      createdAt: day,
      brand: { organization: { name: "Northwind Labs" } },
    },
    {
      id: id(2, "6c"),
      name: "Autumn Draft",
      status: "draft",
      createdAt: day,
      brand: { organization: { name: "Northwind Labs" } },
    },
  ],
};

async function render(f: Facts) {
  resolve(getAllInvoices, invoiceSets[f.invoices].map(invoiceRow));
  resolve(getPendingPayoutsSummary, summary(pendingSets[f.pending]));
  resolve(getStripeBalanceSummary, balances[f.balance]);
  resolve(getRecentCampaigns, recent[f.recent]);
  return renderState(
    `inv:${f.invoices} ready:${f.pending} balance:${f.balance} recent:${f.recent}`,
    f,
    await AdminPage(),
  );
}

let states: RenderedState<Facts>[] = [];

describe("admin home over its data states", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
    states = await renderStates(product(axes), render);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await shootStates("admin-home", states);
  });

  it("says when the Stripe balance is unavailable", () => {
    expect(
      checkStates(states, {
        refusals: [],
        rules: [
          (s, text) =>
            s.facts.balance === "unavailable" &&
            !text.includes("balance unavailable")
              ? "no unavailable notice"
              : null,
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1117: claims no Stripe balance or shortfall when the balance is unavailable", () => {
    const claims = states.filter(
      (s) =>
        s.facts.balance === "unavailable" &&
        /Stripe balance is .*short\./.test(visibleText(s.html)),
    );
    expect(claims.map((s) => s.name)).toEqual([]);
  });
});
