import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CreatorCampaignsPage from "@/app/creator/campaigns/page";
import CreatorHomePage from "@/app/creator/page";
import CreatorPayoutsPage from "@/app/creator/payouts/page";
import {
  getCreatorWorkItems,
  getReleasedPayouts,
} from "@/features/creator-app/db";
import {
  loadPayoutSetupState,
  type PayoutSetupState,
} from "@/features/creator-app/payout-setup";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  type RenderedState,
  renderState,
  renderStates,
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({
  requireCreator: async () => ({
    user: { id: "u1", name: "Elena Costa" },
    organization: { id: "o1", name: "Elena Costa" },
    creator: {
      id: "c1",
      currency: "EUR",
      stripeAccountId: "acct_fake_1",
      stripeVerified: false,
      taxCountry: "DE",
    },
  }),
}));
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/features/creator-app/db", () => ({
  getCreatorWorkItems: vi.fn(),
  getReleasedPayouts: vi.fn(),
}));
vi.mock("@/features/creator-app/payout-setup", () => ({
  loadPayoutSetupState: vi.fn(),
}));

type WorkItem = Awaited<ReturnType<typeof getCreatorWorkItems>>[number];
type Released = Awaited<ReturnType<typeof getReleasedPayouts>>[number];

const DAY = 86_400_000;
const today = new Date("2026-12-15T09:00:00Z");
const now = today.getTime();
const thisYear = new Date(Date.UTC(2026, 0, 2));
const lastYear = new Date(Date.UTC(2025, 5, 2));

const kinds = [
  "pending-future",
  "pending-overdue",
  "pending-published-late",
  "pending-no-deadline",
  "approved",
  "paid-pdf",
  "paid-no-pdf",
  "paid-last-year",
  "completed",
] as const;
type Kind = (typeof kinds)[number];

function item(kind: Kind, i: number, currency: string): WorkItem {
  const paid = kind.startsWith("paid") || kind === "completed";
  const approved = paid || kind === "approved";
  const deadline =
    kind === "pending-no-deadline"
      ? null
      : kind === "pending-future"
        ? new Date(now + 10 * DAY)
        : new Date(now - 5 * DAY);
  const paidAt = kind === "paid-last-year" ? lastYear : thisYear;
  return {
    id: `li_${i}`,
    description: "One sponsored video",
    amount: 120_000 + i * 1000,
    campaign: {
      id: `cmp_${i}`,
      name: `Spring Launch ${i}`,
      status: kind === "completed" ? "completed" : "active",
      currency,
      brand: { organization: { name: "Northwind Labs" } },
    },
    deliverable: {
      description: "Sponsored video with a pinned link",
      status: approved ? "approved" : "pending",
      deadline,
      publishedUrl:
        kind === "pending-published-late" || paid
          ? "https://example.test/post"
          : null,
    },
    payouts: [
      {
        stripeTransferId: paid ? `tr_fake_${i}` : null,
        stripeTransferCreatedAt: paid ? paidAt : null,
        createdAt: paidAt,
        selfBilledInvoice:
          kind === "paid-no-pdf" || !paid
            ? null
            : { stripeInvoicePdf: "https://example.test/sbi.pdf" },
      },
    ],
  };
}

function released(w: WorkItem, creatorCurrency: string | null): Released[] {
  return w.payouts
    .filter((p) => p.stripeTransferId)
    .map((p) => ({
      id: `po_${w.id}`,
      createdAt: p.createdAt,
      currency: w.campaign.currency,
      stripeTransferAmount: w.amount,
      stripeTransferCurrency: w.campaign.currency.toLowerCase(),
      stripeTransferCreatedAt: p.stripeTransferCreatedAt,
      creatorCurrencyAmount: creatorCurrency ? w.amount + 9_000 : null,
      creatorCurrency,
      campaign: w.campaign,
      lineItem: { amount: w.amount },
      selfBilledInvoice: p.selfBilledInvoice,
    }));
}

type Facts = {
  setup: PayoutSetupState;
  work: string;
  items: WorkItem[];
  payouts: Released[];
};

function workSets(): {
  name: string;
  items: WorkItem[];
  creator: string | null;
}[] {
  const sets = [
    { name: "none", items: [] as WorkItem[], creator: null as string | null },
  ];
  kinds.forEach((kind, i) => {
    sets.push({ name: kind, items: [item(kind, i, "EUR")], creator: null });
  });
  sets.push({
    name: "paid-usd-creator",
    items: [item("paid-pdf", 20, "EUR")],
    creator: "usd",
  });
  sets.push({
    name: "mixed-currency",
    items: [item("approved", 30, "EUR"), item("pending-future", 31, "USD")],
    creator: null,
  });
  sets.push({
    name: "seven-rows",
    items: kinds.slice(0, 7).map((k, i) => item(k, 40 + i, "EUR")),
    creator: null,
  });
  return sets;
}

function allFacts(): Facts[] {
  const out: Facts[] = [];
  for (const setup of [
    "not-connected",
    "pending",
    "action-needed",
    "verified",
  ] as const)
    for (const set of workSets()) {
      if (setup === "not-connected" && set.items.length > 0) continue;
      out.push({
        setup,
        work: set.name,
        items: set.items,
        payouts: set.items.flatMap((w) => released(w, set.creator)),
      });
    }
  return out;
}

const pages = {
  home: CreatorHomePage,
  campaigns: CreatorCampaignsPage,
  payouts: CreatorPayoutsPage,
};

const renderPage = (page: keyof typeof pages) => async (f: Facts) => {
  resolve(loadPayoutSetupState, f.setup);
  resolve(getCreatorWorkItems, f.items);
  resolve(getReleasedPayouts, f.payouts);
  return renderState(`${f.setup} work:${f.work}`, f, await pages[page]());
};

const stripeWords = /\b(open|void|uncollectible|Processing reason)\b/i;

const setupCard = (text: string) =>
  text.includes("Set up payouts")
    ? "not-connected"
    : text.includes("Stripe is verifying your details")
      ? "pending"
      : text.includes("Finish your Stripe setup")
        ? "action-needed"
        : "verified";

let home: RenderedState<Facts>[] = [];
let campaigns: RenderedState<Facts>[] = [];
let payouts: RenderedState<Facts>[] = [];

describe("creator portal pages over every reachable state", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(today);
    const facts = allFacts();
    const verified = facts.filter((f) => f.setup === "verified");
    home = await renderStates(facts, renderPage("home"));
    campaigns = await renderStates(verified, renderPage("campaigns"));
    payouts = await renderStates(verified, renderPage("payouts"));
  });
  afterAll(async () => {
    vi.useRealTimers();
    await shootStates("creator-home", home, { width: 1100 });
    await shootStates("creator-campaigns", campaigns, { width: 1100 });
    await shootStates("creator-payouts", payouts, { width: 1100 });
  });

  it("shows creators no Stripe status word", () => {
    expect(
      checkStates([...home, ...campaigns, ...payouts], {
        refusals: [],
        rules: [
          (_, text) =>
            stripeWords.test(text) ? "shows a Stripe status word" : null,
        ],
      }),
    ).toEqual([]);
  });

  it("shows the payout setup card for the setup state, and every campaign the page lists", () => {
    expect(
      checkStates(home, {
        refusals: [],
        rules: [
          (s, text) =>
            setupCard(text) === s.facts.setup
              ? null
              : `setup card says ${setupCard(text)}`,
          (s, text) =>
            s.facts.items.length > 5 && !text.includes("All campaigns")
              ? "no link to all campaigns"
              : null,
          (s, text) => {
            const hidden = s.facts.items
              .slice(0, 5)
              .filter((w) => !text.includes(w.campaign.name));
            return hidden.length
              ? `hides ${hidden.map((w) => w.campaign.name).join(", ")}`
              : null;
          },
        ],
      }),
    ).toEqual([]);
  });
});
