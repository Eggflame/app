import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AdminDeliverableDetailPage from "@/app/admin/campaigns/[id]/deliverables/[deliverableId]/page";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { getAdminDeliverableDetail } from "@/features/deliverables/db";
import { canApprove, canUnapprove } from "@/features/deliverables/status";
import { getInvoiceSummaryByCampaignId } from "@/features/invoices/db";
import { releaseBlockers } from "@/features/payouts/eligibility";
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
} from "@/test/page-states";
import { shootStates } from "@/test/state-shots";

vi.mock("next/navigation", () => import("@/test/next-navigation-stub"));
vi.mock("@/components/ui/dropdown-menu", () => import("@/test/open-menu-stub"));
vi.mock("@/components/shared/platform-icon", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/shared/platform-icon")
  >()),
  PlatformIcon: () => <svg aria-hidden />,
}));
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/safe-action");
vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/lib/fx", () => ({ getRatesForBase: vi.fn(async () => null) }));
vi.mock("@/features/deliverables/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/deliverables/db")>()),
  getAdminDeliverableDetail: vi.fn(),
  getTrackedLinkDailyClicks: vi.fn(async () => []),
}));
vi.mock("@/features/invoices/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/invoices/db")>()),
  getInvoiceSummaryByCampaignId: vi.fn(),
}));

type Deliverable = NonNullable<
  Awaited<ReturnType<typeof getAdminDeliverableDetail>>
>;
type InvoiceSummary = NonNullable<
  Awaited<ReturnType<typeof getInvoiceSummaryByCampaignId>>
>;

const axes = {
  status: ["draft", "active", "completed", "cancelled"],
  archived: [false, true],
  invoice: ["draft", "open", "paid", "refunded", "void", "uncollectible"],
  deliverable: ["pending", "approved"],
  payout: [
    "none",
    "unreleased",
    "claimed",
    "attempted",
    "released",
    "sbiFailed",
    "reversed",
  ],
  published: [false, true],
  link: [false, true],
} as const;

type Facts = ReturnType<typeof product<typeof axes>>[number];

const isReleased = (k: Facts["payout"]) =>
  k === "released" || k === "sbiFailed" || k === "reversed";

function reachable(f: Facts): boolean {
  const released = isReleased(f.payout);
  const tried = released || f.payout === "attempted" || f.payout === "claimed";
  if (tried && f.deliverable !== "approved") return false;
  if (f.status === "draft") {
    return (
      !f.archived &&
      f.invoice === "draft" &&
      !released &&
      !f.published &&
      !f.link &&
      (f.payout === "none" || f.payout === "attempted")
    );
  }
  if (f.invoice === "draft") return false;
  if (f.published && f.status === "cancelled") return false;
  if (f.status === "completed") {
    return (
      released &&
      f.deliverable === "approved" &&
      (f.invoice === "paid" || f.invoice === "refunded")
    );
  }
  if (f.status === "cancelled") {
    return (
      f.invoice === "void" && (f.payout === "none" || f.payout === "attempted")
    );
  }
  if (f.payout === "none") return false;
  if (f.invoice === "void" || f.invoice === "uncollectible") return released;
  if (f.invoice === "open" && f.payout === "reversed") return false;
  return true;
}

const day = new Date("2026-11-02T10:00:00Z");
const campaignId = "64c000000000000000000001";
const deliverableId = "64f000000000000000000001";

function deliverable(f: Facts): Deliverable {
  const released = isReleased(f.payout);
  return {
    id: deliverableId,
    description: "Show the new dashboard in the first minute.",
    status: f.deliverable,
    approvedAt: f.deliverable === "approved" ? day : null,
    createdAt: day,
    updatedAt: day,
    releaseClaimedAt:
      f.payout === "claimed" || f.payout === "attempted" || released
        ? day
        : null,
    publishedUrl: f.published ? "https://video.example.test/watch/1" : null,
    publishedAt: f.published ? day : null,
    deadline: null,
    lineItemId: "64d000000000000000000001",
    channelId: f.published ? "64a100000000000000000001" : null,
    trackedLink: f.link
      ? {
          id: "64a200000000000000000001",
          slug: "spring-elena",
          destinationUrl: "https://northwind.example.test/launch",
          clickCount: 420,
          filteredClickCount: 380,
          createdAt: day,
          deliverableId,
        }
      : null,
    channel: f.published
      ? {
          platform: "youtube",
          handle: "elenacosta",
          url: "https://video.example.test/elenacosta",
        }
      : null,
    lineItem: {
      id: "64d000000000000000000001",
      description: "One sponsored video",
      amount: 60_000,
      createdAt: day,
      updatedAt: day,
      campaignId,
      creatorId: "64a000000000000000000001",
      campaign: {
        id: campaignId,
        name: "Spring Launch",
        currency: "eur",
        status: f.status,
        cancelledAt: f.status === "cancelled" ? day : null,
        archivedAt: f.archived ? day : null,
        brand: { organization: { name: "Northwind Labs" } },
      },
      creator: {
        organizationId: "64b000000000000000000001",
        currency: "eur",
        payoutMode: "manual",
        organization: { name: "Elena Costa" },
        channels: [
          {
            id: "64a100000000000000000001",
            platform: "youtube",
            handle: "elenacosta",
            url: "https://video.example.test/elenacosta",
          },
        ],
        taxIdTypes: [],
        taxCountry: "DE",
      },
      payouts:
        f.payout === "none"
          ? []
          : [
              {
                id: "640000000000000000000001",
                stripeTransferId: released ? "tr_fake_1" : null,
                createdAt: day,
                updatedAt: day,
                currency: "eur",
                campaignId,
                lineItemId: "64d000000000000000000001",
                stripeTransferAmount: released ? 60_000 : null,
                stripeTransferCurrency: released ? "eur" : null,
                stripeTransferCreatedAt: released ? day : null,
                transferAmountReversed: f.payout === "reversed" ? 60_000 : null,
                transferReversedAt: f.payout === "reversed" ? day : null,
                creatorCurrencyAmount: released ? 60_000 : null,
                creatorCurrency: released ? "eur" : null,
                vatTreatmentOverride: null,
                selfBillingStatus:
                  f.payout === "sbiFailed"
                    ? "failed"
                    : f.payout === "released"
                      ? "issued"
                      : "pending",
                selfBillingStartedAt: null,
                transferRefusals: null,
                transferAttemptedAt:
                  released || f.payout === "attempted" ? day : null,
                transferKeyUsedAt:
                  released || f.payout === "attempted" ? day : null,
                selfBilledInvoice:
                  f.payout === "released"
                    ? {
                        stripeInvoiceHostedUrl: "https://example.test/sbi",
                        stripeInvoiceNumber: "SB-0001",
                        createdAt: day,
                      }
                    : null,
              },
            ],
    },
  };
}

function invoice(f: Facts): InvoiceSummary {
  const paid = f.invoice === "paid" || f.invoice === "refunded";
  return {
    id: "64f100000000000000000001",
    stripeInvoiceId: "in_fake_1",
    stripeInvoiceStatus: f.invoice === "refunded" ? "paid" : f.invoice,
    stripeInvoicePaidAt: paid ? day : null,
    stripeInvoiceDueDate: f.invoice === "draft" ? null : day,
    stripeInvoiceAmountDue: asCents(100_000),
    stripeInvoiceTax: null,
    currency: "eur",
    createdAt: day,
    fundsAvailableAt: paid ? day : null,
    amountRefunded: f.invoice === "refunded" ? asCents(100_000) : null,
    amountCredited: null,
  };
}

const label = (f: Facts) =>
  [
    f.status + (f.archived ? "+archived" : ""),
    `inv:${f.invoice}`,
    `del:${f.deliverable}`,
    `payout:${f.payout}`,
    f.published ? "published" : "",
    f.link ? "link" : "",
  ]
    .filter(Boolean)
    .join(" ");

async function render(f: Facts) {
  resolve(getAdminDeliverableDetail, deliverable(f));
  resolve(getInvoiceSummaryByCampaignId, invoice(f));
  const element = await AdminDeliverableDetailPage({
    params: Promise.resolve({ id: campaignId, deliverableId }),
  });
  return renderState(label(f), f, element);
}

const locked = (f: Facts) =>
  isCampaignLocked({ status: f.status, archivedAt: f.archived ? day : null })
    ? LOCKED_CAMPAIGN_MESSAGE
    : null;

const releaseGate = (f: Facts) => ({
  payout: { stripeTransferId: isReleased(f.payout) ? "tr_fake_1" : null },
  invoice: {
    stripeInvoiceStatus: f.invoice === "refunded" ? "paid" : f.invoice,
    fundsAvailableAt: null,
    amountRefunded: asCents(f.invoice === "refunded" ? 100_000 : 0),
    amountCredited: asCents(0),
  },
  deliverable: { status: f.deliverable },
  lineItem: { amount: asCents(60_000) },
});

function undoRefusal(f: Facts): string | null {
  if (locked(f)) return locked(f);
  if (f.deliverable !== "approved") return "not approved";
  const unapprovable = canUnapprove({
    payoutTransferId: isReleased(f.payout) ? "tr_fake_1" : null,
    transferAttempted: isReleased(f.payout) || f.payout === "attempted",
  });
  if (!unapprovable) return "a transfer was attempted";
  return f.payout === "claimed" ? "the release is claimed" : null;
}

const refusals: ServerRefusal<Facts>[] = [
  {
    action: "Approve deliverable",
    refuses: (f) =>
      locked(f) ??
      (f.deliverable === "approved"
        ? "already approved"
        : canApprove({ campaignStatus: f.status })
          ? null
          : "the campaign is not active"),
  },
  {
    action: /^Release €/,
    refuses: (f) => locked(f) ?? releaseBlockers(releaseGate(f))[0] ?? null,
  },
  {
    action: "Undo approval",
    refuses: (f) =>
      f.payout === "attempted" || f.payout === "claimed"
        ? null
        : undoRefusal(f),
  },
];

let states: RenderedState<Facts>[] = [];

describe("admin deliverable page over every reachable state", () => {
  beforeAll(async () => {
    vi.stubEnv("SHORT_LINK_BASE_URL", "https://go.example.test");
    states = await renderStates(product(axes).filter(reachable), render);
  });
  afterAll(() =>
    shootStates("admin-deliverable", states, {
      key: ({ facts: f }) =>
        [
          f.status,
          f.archived,
          f.invoice === "refunded" ? "paid" : f.invoice,
          f.deliverable,
          f.payout === "claimed" ? "attempted" : f.payout,
          f.published === f.link,
        ].join("|"),
    }),
  );

  it("offers no action the server refuses", () => {
    expect(checkStates(states, { refusals })).toEqual([]);
  });

  it.fails("#1119: offers no Undo approval once a release was attempted or claimed", () => {
    expect(
      refusedOffers(states, [
        { action: "Undo approval", refuses: undoRefusal },
      ]),
    ).toEqual([]);
  });
});
