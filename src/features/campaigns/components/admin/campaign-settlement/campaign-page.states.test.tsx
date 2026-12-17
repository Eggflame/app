import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CampaignDetailPage from "@/app/admin/campaigns/[id]/(overview)/page";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";
import { canApprove } from "@/features/deliverables/status";
import {
  getInvoiceHistoryForCampaign,
  getInvoiceSummaryByCampaignId,
  getVoidedInvoicesForCampaign,
} from "@/features/invoices/db";
import { getPayoutsByCampaignId } from "@/features/payouts/db";
import { asCents } from "@/lib/money";
import { resolve } from "@/test/helpers";
import {
  checkStates,
  type RenderedState,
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
vi.mock("@/lib/locale", () => ({
  getLocale: async () => "en-US",
  getTimeZone: async () => "Europe/Amsterdam",
}));
vi.mock("@/lib/fx", () => ({ getRatesForBase: vi.fn(async () => null) }));
vi.mock("@/features/campaigns/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/campaigns/db")>()),
  getAdminCampaignWithRelations: vi.fn(),
}));
vi.mock("@/features/brands/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/brands/db")>()),
  getAllBrands: vi.fn(async () => [
    {
      id: "64e000000000000000000001",
      organizationId: "64e000000000000000000002",
      stripeCustomerId: "cus_fake_1",
      currency: "eur",
      paymentTerms: 30,
      vatTreatment: "reverse_charge",
      name: "Northwind Labs",
    },
  ]),
}));
vi.mock("@/features/creators/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/creators/db")>()),
  getCreatorsForCampaignCreate: vi.fn(async () =>
    ["Elena Costa", "Jonas Weber"].map((name, i) => ({
      id: `64a${String(i).padStart(21, "0")}`,
      name,
      stripeVerified: true,
      currency: "eur",
      channels: [],
      taxCountry: "DE",
      vatTreatment: "none",
    })),
  ),
}));
vi.mock("@/features/invoices/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/invoices/db")>()),
  getInvoiceSummaryByCampaignId: vi.fn(),
  getInvoiceHistoryForCampaign: vi.fn(),
  getVoidedInvoicesForCampaign: vi.fn(),
}));
vi.mock("@/features/payouts/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/payouts/db")>()),
  getPayoutsByCampaignId: vi.fn(),
}));
vi.mock("@/features/payouts/stripe", () => ({
  getStripeAvailableBalance: vi.fn(async () => 500_000),
}));

type Campaign = NonNullable<
  Awaited<ReturnType<typeof getAdminCampaignWithRelations>>
>;
type PayoutRow = Awaited<ReturnType<typeof getPayoutsByCampaignId>>[number];
type InvoiceSummary = NonNullable<
  Awaited<ReturnType<typeof getInvoiceSummaryByCampaignId>>
>;
type InvoiceHistory = Awaited<ReturnType<typeof getInvoiceHistoryForCampaign>>;

const statuses = ["draft", "active", "completed", "cancelled"] as const;
const invoiceKinds = [
  "none",
  "draft",
  "open",
  "paid",
  "refunded",
  "void",
  "uncollectible",
] as const;
const rowKinds = [
  "pending",
  "approved",
  "released",
  "sbiFailed",
  "reversed",
  "noPayout",
] as const;
type RowKind = (typeof rowKinds)[number];

type Facts = {
  status: (typeof statuses)[number];
  archived: boolean;
  invoice: (typeof invoiceKinds)[number];
  rows: RowKind[];
  voidedBefore: boolean;
};

const released = (k: RowKind) =>
  k === "released" || k === "sbiFailed" || k === "reversed";

function reachable(f: Facts): boolean {
  const anyReleased = f.rows.some(released);
  if (f.status === "draft") {
    return (
      !f.archived &&
      f.invoice === "draft" &&
      f.rows.every((k) => k === "noPayout")
    );
  }
  if (f.status === "completed") {
    return (
      (f.invoice === "paid" || f.invoice === "refunded") &&
      f.rows.every(released)
    );
  }
  if (f.status === "cancelled") {
    return (
      f.invoice === "void" &&
      !anyReleased &&
      f.rows.every(
        (k) => k === "noPayout" || k === "pending" || k === "approved",
      )
    );
  }
  if (f.rows.includes("noPayout")) return false;
  if (f.invoice === "none" || f.invoice === "draft") return !anyReleased;
  if (f.invoice === "void" || f.invoice === "uncollectible") return anyReleased;
  if (f.invoice === "open") return f.rows.every((k) => k !== "reversed");
  if (
    f.rows.every(released) &&
    (f.invoice === "paid" || f.invoice === "refunded")
  ) {
    return false;
  }
  return true;
}

function rowSets(): RowKind[][] {
  const sets: RowKind[][] = [];
  for (let i = 0; i < rowKinds.length; i++) {
    sets.push([rowKinds[i]]);
    for (let j = i; j < rowKinds.length; j++)
      sets.push([rowKinds[i], rowKinds[j]]);
  }
  return sets;
}

function allFacts(): Facts[] {
  const out: Facts[] = [];
  for (const status of statuses)
    for (const archived of [false, true])
      for (const invoice of invoiceKinds)
        for (const rows of rowSets())
          for (const voidedBefore of [false, true]) {
            const f = { status, archived, invoice, rows, voidedBefore };
            if (
              reachable(f) &&
              (!voidedBefore ||
                (rows.length === 1 && !archived && status !== "cancelled"))
            ) {
              out.push(f);
            }
          }
  return out;
}

const day = new Date("2026-11-02T10:00:00Z");
const campaignId = "64c000000000000000000001";
const oid = (prefix: string, i: number) =>
  `${prefix}${String(i).padStart(24 - prefix.length, "0")}`;

function campaign(f: Facts): Campaign {
  return {
    id: campaignId,
    name: "Spring Launch",
    brief: "Two videos on the new release.",
    internalNotes: null,
    referenceId: "PO-1001",
    status: f.status,
    currency: "eur",
    platformFeeAmount: 40_000,
    platformFeePercent: null,
    paymentTermsDays: 30,
    createdAt: day,
    updatedAt: day,
    activatedAt: f.status === "draft" ? null : day,
    activationStartedAt: null,
    invoiceWriteStartedAt: null,
    completedAt: f.status === "completed" ? day : null,
    cancelledAt: f.status === "cancelled" ? day : null,
    archivedAt: f.archived ? day : null,
    targetDate: null,
    destinationUrl: null,
    brandId: "64e000000000000000000001",
    brand: {
      id: "64e000000000000000000001",
      organizationId: "64e000000000000000000002",
      stripeCustomerId: "cus_fake_1",
      billingEmail: "billing@example.test",
      billingAddress: {
        line1: "Main 1",
        line2: null,
        city: "Berlin",
        state: null,
        postalCode: "10115",
        country: "DE",
      },
      taxId: "DE123456789",
      taxIdType: "eu_vat",
      currency: "eur",
      paymentTerms: 30,
      invoiceRecipients: [],
      platformMetadata: null,
      createdAt: day,
      updatedAt: day,
      organization: {
        id: "64e000000000000000000002",
        name: "Northwind Labs",
        slug: "northwind",
        logo: null,
        createdAt: day,
        metadata: null,
        internalNotes: null,
      },
    },
    lineItems: f.rows.map((k, i) => ({
      id: oid("64d", i),
      description: i === 0 ? "One sponsored video" : "Two short clips",
      amount: 60_000,
      createdAt: day,
      updatedAt: day,
      campaignId,
      creatorId: oid("64a", i),
      creator: {
        id: oid("64a", i),
        organizationId: oid("64b", i),
        stripeAccountId: `acct_fake_${i}`,
        stripeVerified: true,
        currency: "eur",
        taxCountry: "DE",
        taxIdTypes: [],
        selfBillingAgreedAt: day,
        stripeBuyerCustomerId: null,
        payoutMode: "manual",
        platformMetadata: null,
        createdAt: day,
        updatedAt: day,
        organization: {
          id: oid("64b", i),
          name: i === 0 ? "Elena Costa" : "Jonas Weber",
          slug: i === 0 ? "elena" : "jonas",
          logo: null,
          createdAt: day,
          metadata: null,
          internalNotes: null,
        },
      },
      deliverable: {
        id: oid("64f", i),
        status:
          k === "pending" || (k === "noPayout" && i === 0)
            ? "pending"
            : "approved",
        description: "",
        createdAt: day,
        updatedAt: day,
        trackedLink: null,
        approvedAt: k === "pending" ? null : day,
        channelId: null,
        publishedUrl: null,
        publishedAt: null,
        deadline: null,
        channel: null,
      },
    })),
  };
}

function payouts(f: Facts): PayoutRow[] {
  return f.rows.flatMap((k, i) =>
    k === "noPayout"
      ? []
      : [
          {
            id: oid("640", i),
            stripeTransferId: released(k) ? `tr_fake_${i}` : null,
            createdAt: day,
            updatedAt: day,
            currency: "eur",
            campaignId,
            lineItemId: oid("64d", i),
            stripeTransferAmount: released(k) ? 60_000 : null,
            stripeTransferCurrency: released(k) ? "eur" : null,
            stripeTransferCreatedAt: released(k) ? day : null,
            transferAmountReversed: k === "reversed" ? 60_000 : null,
            transferReversedAt: k === "reversed" ? day : null,
            creatorCurrencyAmount: released(k) ? 60_000 : null,
            creatorCurrency: released(k) ? "eur" : null,
            vatTreatmentOverride: null,
            selfBillingStatus:
              k === "sbiFailed"
                ? "failed"
                : k === "released"
                  ? "issued"
                  : "pending",
            selfBillingStartedAt: null,
            transferRefusals: null,
            transferAttemptedAt: released(k) ? day : null,
            transferKeyUsedAt: released(k) ? day : null,
            campaign: {
              id: campaignId,
              name: "Spring Launch",
              brand: {
                id: "64e000000000000000000001",
                organization: { name: "Northwind Labs", slug: "northwind" },
              },
            },
            lineItem: {
              id: oid("64d", i),
              description: i === 0 ? "One sponsored video" : "Two short clips",
              amount: 60_000,
              deliverable: { status: k === "pending" ? "pending" : "approved" },
              creator: {
                id: oid("64a", i),
                stripeAccountId: `acct_fake_${i}`,
                organization: {
                  name: i === 0 ? "Elena Costa" : "Jonas Weber",
                  slug: i === 0 ? "elena" : "jonas",
                },
              },
            },
            selfBilledInvoice:
              k === "released"
                ? {
                    stripeInvoiceHostedUrl: "https://example.test/sbi",
                    stripeInvoiceNumber: `SB-000${i}`,
                  }
                : null,
          },
        ],
  );
}

function invoice(f: Facts): InvoiceSummary | null {
  if (f.invoice === "none") return null;
  const paid = f.invoice === "paid" || f.invoice === "refunded";
  return {
    id: "64f100000000000000000001",
    stripeInvoiceId: "in_fake_1",
    stripeInvoiceStatus: f.invoice === "refunded" ? "paid" : f.invoice,
    stripeInvoicePaidAt: paid ? day : null,
    stripeInvoiceDueDate: f.invoice === "draft" ? null : day,
    stripeInvoiceAmountDue: asCents(invoiceTotal(f)),
    stripeInvoiceTax: null,
    currency: "eur",
    createdAt: day,
    fundsAvailableAt: paid ? day : null,
    amountRefunded: f.invoice === "refunded" ? asCents(invoiceTotal(f)) : null,
    amountCredited: null,
  };
}

function invoiceTotal(f: Facts) {
  return f.rows.length * 60_000 + 40_000;
}

function history(f: Facts): InvoiceHistory {
  const current = invoice(f);
  const rows: InvoiceHistory = [];
  if (current) {
    rows.push({
      id: current.id,
      stripeInvoiceId: current.stripeInvoiceId,
      stripeInvoiceNumber: "INV-0002",
      stripeInvoiceStatus: current.stripeInvoiceStatus,
      stripeInvoiceAmountDue: current.stripeInvoiceAmountDue,
      stripeInvoiceAmountPaid: null,
      stripeInvoicePaidAt: current.stripeInvoicePaidAt,
      stripeInvoiceVoidedAt: f.invoice === "void" ? day : null,
      stripeInvoiceDueDate: current.stripeInvoiceDueDate,
      currency: "eur",
      createdAt: day,
      updatedAt: day,
    });
  }
  if (f.voidedBefore) {
    rows.push({
      id: "64f100000000000000000000",
      stripeInvoiceId: "in_fake_0",
      stripeInvoiceNumber: "INV-0001",
      stripeInvoiceStatus: "void",
      stripeInvoiceAmountDue: null,
      stripeInvoiceAmountPaid: null,
      stripeInvoicePaidAt: null,
      stripeInvoiceVoidedAt: day,
      stripeInvoiceDueDate: day,
      currency: "eur",
      createdAt: day,
      updatedAt: day,
    });
  }
  return rows;
}

const label = (f: Facts) =>
  [
    f.status + (f.archived ? "+archived" : ""),
    `inv:${f.invoice}`,
    `rows:${f.rows.join(",")}`,
    f.voidedBefore ? "voided-before" : "",
  ]
    .join(" ")
    .trim();

async function render(
  f: Facts,
  tab: "deliverables" | "payouts" = "deliverables",
) {
  resolve(getAdminCampaignWithRelations, campaign(f));
  resolve(getPayoutsByCampaignId, payouts(f));
  resolve(getInvoiceSummaryByCampaignId, invoice(f));
  const h = history(f);
  resolve(getInvoiceHistoryForCampaign, h);
  resolve(
    getVoidedInvoicesForCampaign,
    h
      .filter((i) => i.stripeInvoiceStatus === "void")
      .map((i) => ({
        id: i.id,
        stripeInvoiceNumber: i.stripeInvoiceNumber,
        stripeInvoiceVoidedAt: i.stripeInvoiceVoidedAt,
        updatedAt: i.updatedAt,
      })),
  );
  const element = await CampaignDetailPage({
    params: Promise.resolve({ id: campaignId }),
  });
  return renderState(`${label(f)} [${tab}]`, f, element, {
    searchParams: tab === "payouts" ? "?tab=payouts" : "",
  });
}

const isLocked = (f: Facts) =>
  isCampaignLocked({ status: f.status, archivedAt: f.archived ? day : null });
const locked = (f: Facts) => (isLocked(f) ? LOCKED_CAMPAIGN_MESSAGE : null);
const approvable = (f: Facts) =>
  locked(f) ??
  (canApprove({ campaignStatus: f.status })
    ? null
    : "the campaign is not active");

const refusals: ServerRefusal<Facts>[] = [
  { action: "Approve", refuses: approvable },
  { action: "Approve all", refuses: approvable },
  { action: /^Release €/, refuses: locked },
  { action: "Add link", refuses: locked },
  {
    action: "Retry invoice creation",
    refuses: (f) =>
      locked(f) ??
      (f.status === "draft"
        ? "draft campaign"
        : f.invoice !== "none" && f.invoice !== "draft"
          ? "campaign already has an invoice"
          : null),
  },
  {
    action: "Issue replacement invoice",
    refuses: (f) => {
      const gate = canIssueReplacementInvoice({
        status: f.status,
        archived: f.archived,
        hasReleasedPayout: f.rows.some(released),
        latestInvoiceStatus: f.invoice === "none" ? null : f.invoice,
      });
      return gate.ok ? null : gate.reason;
    },
  },
];

let states: RenderedState<Facts>[] = [];

describe("admin campaign page over every reachable state", () => {
  beforeAll(async () => {
    states = await renderStates(allFacts(), (f) => render(f));
  });
  afterAll(async () => {
    const richest = [...states].sort(
      (a, b) =>
        new Set(b.facts.rows).size - new Set(a.facts.rows).size ||
        Number(b.facts.voidedBefore) - Number(a.facts.voidedBefore),
    );
    const key = (s: RenderedState<Facts>) =>
      [s.facts.status, s.facts.archived, s.facts.invoice].join("|");
    const picked = richest.filter(
      (s, i) => richest.findIndex((t) => key(t) === key(s)) === i,
    );
    const withPayouts = [];
    for (const s of picked) {
      withPayouts.push(s);
      if (s.facts.status !== "draft")
        withPayouts.push(await render(s.facts, "payouts"));
    }
    await shootStates("admin-campaign", withPayouts, {
      width: 1440,
      key: (s) => s.name,
    });
  });

  it("offers no action the server refuses, and keeps draft and cancelled campaigns plain", () => {
    expect(
      checkStates(states, {
        refusals,
        rules: [
          (s, text) =>
            s.facts.status === "draft" && /Payouts\s*\d/.test(text)
              ? "draft shows the settlement tabs"
              : null,
          (s, text) =>
            s.facts.status === "cancelled" && !text.includes("Cancelled here")
              ? "cancelled campaign does not say so"
              : null,
          (s, text) =>
            s.facts.status === "active" &&
            !s.facts.archived &&
            (s.facts.invoice === "none" || s.facts.invoice === "draft") &&
            !text.includes("Retry invoice creation")
              ? "active unlocked campaign without a finalized invoice hides Retry invoice creation"
              : null,
        ],
      }),
    ).toEqual([]);
  });

  it("#1120: shows the releasable count on the Payouts tab, as docs/domain/campaigns.md says", () => {
    const counted = states.filter(
      (s) =>
        s.name === "active inv:open rows:pending,approved [deliverables]" &&
        visibleText(s.html).includes("Payouts 2"),
    );
    expect(counted.map((s) => s.name)).toEqual([]);
  });
});
