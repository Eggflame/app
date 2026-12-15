import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CreatorDetailPage from "@/app/admin/creators/[id]/page";
import { canDeleteOrganization } from "@/features/admins/db";
import { getOrganizationApiKeys } from "@/features/api-keys/db";
import { getLatestInvitationSentAt } from "@/features/auth/db";
import {
  getCreatorDetail,
  getOwedPayoutsForCreator,
} from "@/features/creators/db";
import {
  type CreatorStripeAccount,
  getCreatorStripeAccount,
} from "@/features/creators/stripe-account";
import { reject, resolve } from "@/test/helpers";
import {
  checkStates,
  product,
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
vi.mock("@/lib/locale", () => ({ getLocale: async () => "en-US" }));
vi.mock("@/features/creators/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/creators/db")>()),
  getCreatorDetail: vi.fn(),
  getOwedPayoutsForCreator: vi.fn(),
}));
vi.mock("@/features/admins/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/admins/db")>()),
  canDeleteOrganization: vi.fn(),
}));
vi.mock("@/features/api-keys/db", () => ({ getOrganizationApiKeys: vi.fn() }));
vi.mock("@/features/auth/db", () => ({ getLatestInvitationSentAt: vi.fn() }));
vi.mock("@/features/creators/stripe-account", () => ({
  getCreatorStripeAccount: vi.fn(),
}));

type Detail = NonNullable<Awaited<ReturnType<typeof getCreatorDetail>>>;

const live = {
  unreachable: null,
  fresh: {
    isDetailsSubmitted: false,
    isRecipientActive: false,
    isMerchantActive: false,
    currentlyDue: ["Provide a bank account"],
    isVerified: false,
  },
  submitted: {
    isDetailsSubmitted: true,
    isRecipientActive: false,
    isMerchantActive: false,
    currentlyDue: [],
    isVerified: false,
  },
  recipientOnly: {
    isDetailsSubmitted: true,
    isRecipientActive: true,
    isMerchantActive: false,
    currentlyDue: [],
    isVerified: false,
  },
  active: {
    isDetailsSubmitted: true,
    isRecipientActive: true,
    isMerchantActive: true,
    currentlyDue: [],
    isVerified: true,
  },
  recollected: {
    isDetailsSubmitted: false,
    isRecipientActive: true,
    isMerchantActive: true,
    currentlyDue: ["Verify identity"],
    isVerified: false,
  },
} satisfies Record<string, CreatorStripeAccount | null>;

const axes = {
  password: [false, true],
  invited: [false, true],
  account: ["none", ...(Object.keys(live) as (keyof typeof live)[])],
  mirrorVerified: [false, true],
  owed: [0, 1, 2],
  deletable: [false, true],
  channels: [false, true],
  taxCountry: ["NL", "DE", "US"],
} as const;

type Facts = ReturnType<typeof product<typeof axes>>[number];

function reachable(f: Facts): boolean {
  if (!f.password && (f.account !== "none" || f.channels)) return false;
  if (f.password && f.invited) return false;
  if (f.account === "none" && (f.mirrorVerified || f.owed > 0)) return false;
  if (f.account !== "none" && !f.channels) return false;
  if (f.owed > 0 && f.deletable) return false;
  const liveVerified = f.account === "active";
  if (f.account !== "unreachable" && f.account !== "none") {
    if (f.mirrorVerified !== liveVerified && f.account !== "recollected")
      return false;
  }
  return true;
}

const day = new Date("2026-11-02T10:00:00Z");
const orgId = "64a000000000000000000002";

function detail(f: Facts): Detail {
  return {
    id: orgId,
    name: "Elena Costa",
    slug: "elena",
    logo: null,
    createdAt: day,
    metadata: null,
    internalNotes: null,
    creator: {
      id: "64a000000000000000000001",
      organizationId: orgId,
      stripeAccountId: f.account === "none" ? null : "acct_fake_1",
      stripeVerified: f.mirrorVerified,
      currency: "eur",
      taxCountry: f.taxCountry,
      taxIdTypes: f.taxCountry === "US" ? [] : ["eu_vat"],
      selfBillingAgreedAt: f.account === "none" ? null : day,
      stripeBuyerCustomerId: null,
      payoutMode: "manual",
      platformMetadata: null,
      createdAt: day,
      updatedAt: day,
      channels: f.channels
        ? [
            {
              id: "64a100000000000000000001",
              platform: "youtube",
              handle: "@elenacosta",
              url: "https://youtube.example/@elenacosta",
              followerCount: 120_000,
              createdAt: day,
              updatedAt: day,
              creatorId: "64a000000000000000000001",
            },
          ]
        : [],
    },
    members: [
      {
        id: "64a200000000000000000001",
        organizationId: orgId,
        userId: "64a300000000000000000001",
        role: "owner",
        createdAt: day,
        user: {
          id: "64a300000000000000000001",
          name: "Elena Costa",
          email: "elena@example.test",
          role: "user",
          accounts: f.password ? [{ id: "64a400000000000000000001" }] : [],
        },
      },
    ],
    invitations: [],
    campaigns: [],
  };
}

function label(f: Facts): string {
  return [
    f.password ? "password" : f.invited ? "invite-sent" : "not-invited",
    `stripe:${f.account}`,
    `mirror:${f.mirrorVerified ? "verified" : "unverified"}`,
    `owed:${f.owed}`,
    f.deletable ? "deletable" : "kept",
    f.channels ? "channels" : "no-channels",
    f.taxCountry,
  ].join(" ");
}

const blocker = "Has 2 payouts";

async function render(f: Facts) {
  resolve(getCreatorDetail, detail(f));
  resolve(
    getOwedPayoutsForCreator,
    Array.from({ length: f.owed }, (_, i) => ({
      currency: "eur",
      lineItem: {
        amount: 60_000 + i * 10_000,
        creatorId: "64a000000000000000000001",
      },
    })),
  );
  resolve(
    canDeleteOrganization,
    f.deletable
      ? { success: true, message: "" }
      : { success: false, message: blocker },
  );
  resolve(getOrganizationApiKeys, []);
  resolve(getLatestInvitationSentAt, f.invited ? day : null);
  if (f.account === "unreachable")
    reject(
      getCreatorStripeAccount,
      new Error("Failed to fetch account status"),
    );
  else if (f.account !== "none")
    resolve(getCreatorStripeAccount, live[f.account]);
  const element = await CreatorDetailPage({
    params: Promise.resolve({ id: orgId }),
  });
  return renderState(label(f), f, element, { searchParams: "" });
}

const refusals: ServerRefusal<Facts>[] = [
  {
    action: "Delete creator",
    refuses: (f) =>
      f.deletable ? null : `Cannot delete organization: ${blocker}`,
  },
];

let states: RenderedState<Facts>[] = [];

describe("admin creator page over every reachable state", () => {
  beforeAll(async () => {
    states = await renderStates(product(axes).filter(reachable), render);
  });
  afterAll(() =>
    shootStates(
      "admin-creator",
      states.filter((s) => s.facts.taxCountry !== "US" && s.facts.owed !== 1),
      { key: (s) => `${s.facts.account} ${visibleText(s.html)}` },
    ),
  );

  it("offers no refused action, an invite only before a password, and owed money as owed", () => {
    expect(
      checkStates(states, {
        refusals,
        rules: [
          (s, text) =>
            s.facts.password &&
            /Resend invite|Send invite/.test(text.split("Overview")[0] ?? "")
              ? "invite offered to a creator with a password"
              : null,
          (s, text) =>
            (s.facts.owed === 0) !== text.includes("Nothing owed")
              ? `owed ${s.facts.owed}, but the page disagrees`
              : null,
        ],
      }),
    ).toEqual([]);
  });

  it.fails("#1114: a failed Stripe read never says Onboarding incomplete", () => {
    const misread = states.filter(
      (s) =>
        s.facts.account === "unreachable" &&
        visibleText(s.html).includes("Onboarding incomplete"),
    );
    expect(misread.map((s) => s.name)).toEqual([]);
  });
});
