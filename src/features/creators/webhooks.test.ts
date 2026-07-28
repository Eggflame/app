import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    creator: { findFirst: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: {
    v2: { core: { accounts: { retrieve: vi.fn() } } },
  },
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { handleAccountUpdated } from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

type AccountOverrides = {
  merchantStatus?: string;
  recipientStatus?: string;
  deadlineStatus?: string | null;
  entries?: { awaiting_action_from: string; description: string }[];
  currency?: string | null;
  identity?: Record<string, unknown> | null;
};

function account(overrides: AccountOverrides = {}) {
  return {
    id: "acct_1",
    configuration: {
      merchant: {
        capabilities: {
          card_payments: { status: overrides.merchantStatus ?? "active" },
        },
      },
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { status: overrides.recipientStatus ?? "active" },
          },
        },
      },
    },
    requirements: {
      summary: {
        minimum_deadline: {
          status:
            overrides.deadlineStatus === undefined
              ? null
              : overrides.deadlineStatus,
        },
      },
      entries: overrides.entries ?? [],
    },
    defaults: {
      currency: overrides.currency === undefined ? "eur" : overrides.currency,
    },
    identity:
      overrides.identity === undefined
        ? {
            country: "de",
            business_details: { id_numbers: [{ type: "de_vat" }] },
          }
        : overrides.identity,
  };
}

function setAccount(value: ReturnType<typeof account>) {
  vi.mocked(stripe.v2.core.accounts.retrieve).mockResolvedValue(value as never);
}

function setCreator(row: { id: string; organizationId: string } | null) {
  vi.mocked(db.creator.findFirst).mockResolvedValue(row as never);
}

function updateData(): Record<string, unknown> {
  return vi.mocked(db.creator.update).mock.calls[0][0].data as Record<
    string,
    unknown
  >;
}

describe("handleAccountUpdated", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.creator.update).mockResolvedValue({ id: "cr_1" } as never);
    setCreator({ id: "cr_1", organizationId: "org_1" });
    setAccount(account());
  });

  it("resolves the creator by Stripe account id", async () => {
    await handleAccountUpdated("acct_1");

    expect(db.creator.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeAccountId: "acct_1" } }),
    );
  });

  it("re-fetches the v2 account with the identity and capability includes", async () => {
    await handleAccountUpdated("acct_1");

    expect(stripe.v2.core.accounts.retrieve).toHaveBeenCalledWith("acct_1", {
      include: [
        "identity",
        "requirements",
        "configuration.merchant",
        "configuration.recipient",
        "defaults",
      ],
    });
  });

  it("writes verification, uppercased currency, tax type and tax country", async () => {
    await handleAccountUpdated("acct_1");

    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "cr_1" },
      data: {
        stripeVerified: true,
        currency: "EUR",
        taxIdType: "de_vat",
        taxCountry: "DE",
      },
    });
  });

  it("warns and skips the Stripe fetch when no creator matches", async () => {
    setCreator(null);

    await handleAccountUpdated("acct_unknown");

    expect(stripe.v2.core.accounts.retrieve).not.toHaveBeenCalled();
    expect(db.creator.update).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { stripeAccountId: "acct_unknown" },
      "Received Stripe account event for unknown creator",
    );
  });

  it("flips stripeVerified false when the merchant capability is not active", async () => {
    setAccount(account({ merchantStatus: "pending" }));

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ stripeVerified: false });
  });

  it("flips stripeVerified false when the recipient capability is not active", async () => {
    setAccount(account({ recipientStatus: "pending" }));

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ stripeVerified: false });
  });

  it("flips stripeVerified false while a user-action requirement is outstanding", async () => {
    setAccount(
      account({
        entries: [
          { awaiting_action_from: "user", description: "identity_document" },
        ],
      }),
    );

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ stripeVerified: false });
  });

  it("stays verified when the only outstanding entry awaits Stripe, not the user", async () => {
    setAccount(
      account({
        entries: [
          { awaiting_action_from: "stripe", description: "under_review" },
        ],
      }),
    );

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ stripeVerified: true });
  });

  it("flips back to verified once the capabilities go active again", async () => {
    setAccount(account({ merchantStatus: "pending" }));
    await handleAccountUpdated("acct_1");
    expect(updateData()).toMatchObject({ stripeVerified: false });

    vi.mocked(db.creator.update).mockClear();
    setAccount(account());
    await handleAccountUpdated("acct_1");
    expect(updateData()).toMatchObject({ stripeVerified: true });
  });

  it("omits currency entirely when Stripe has no default", async () => {
    setAccount(account({ currency: null }));

    await handleAccountUpdated("acct_1");

    expect("currency" in updateData()).toBe(false);
  });

  it("falls back to the individual id number type when there is no business one", async () => {
    setAccount(
      account({
        identity: {
          country: "fr",
          individual: { id_numbers: [{ type: "fr_nir" }] },
        },
      }),
    );

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({
      taxIdType: "fr_nir",
      taxCountry: "FR",
    });
  });

  it("prefers the business id number type over the individual one", async () => {
    setAccount(
      account({
        identity: {
          country: "de",
          business_details: { id_numbers: [{ type: "de_vat" }] },
          individual: { id_numbers: [{ type: "de_stn" }] },
        },
      }),
    );

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ taxIdType: "de_vat" });
  });

  it("nulls tax fields for an account with no identity block", async () => {
    setAccount(account({ identity: null }));

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ taxIdType: null, taxCountry: null });
  });

  it("nulls tax fields when identity carries no id numbers or country", async () => {
    setAccount(account({ identity: {} }));

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ taxIdType: null, taxCountry: null });
  });

  it("treats an eventually_due deadline as still verified", async () => {
    setAccount(account({ deadlineStatus: "eventually_due" }));

    await handleAccountUpdated("acct_1");

    expect(updateData()).toMatchObject({ stripeVerified: true });
  });

  it("propagates a creator lookup failure so Stripe retries", async () => {
    vi.mocked(db.creator.findFirst).mockRejectedValue(new Error("db down"));

    await expect(handleAccountUpdated("acct_1")).rejects.toThrow("db down");
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("propagates a Stripe retrieve failure without writing", async () => {
    vi.mocked(stripe.v2.core.accounts.retrieve).mockRejectedValue(
      new Error("stripe down"),
    );

    await expect(handleAccountUpdated("acct_1")).rejects.toThrow("stripe down");
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("propagates a creator write failure so Stripe retries", async () => {
    vi.mocked(db.creator.update).mockRejectedValue(new Error("write failed"));

    await expect(handleAccountUpdated("acct_1")).rejects.toThrow(
      "write failed",
    );
  });
});
