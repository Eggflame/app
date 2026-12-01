import { describe, expect, it } from "vitest";
import { deriveCreatorStripeAccount } from "./stripe-account";

type V2Account = Parameters<typeof deriveCreatorStripeAccount>[0];

function buildAccount(overrides: Record<string, unknown> = {}): V2Account {
  return {
    id: "acct_1",
    requirements: {
      summary: { minimum_deadline: { status: null } },
      entries: [],
    },
    configuration: {
      merchant: { capabilities: { card_payments: { status: "active" } } },
      recipient: {
        capabilities: {
          stripe_balance: { stripe_transfers: { status: "active" } },
        },
      },
    },
    ...overrides,
  } as unknown as V2Account;
}

describe("deriveCreatorStripeAccount", () => {
  it("derives a fully verified account", () => {
    expect(deriveCreatorStripeAccount(buildAccount())).toEqual({
      isDetailsSubmitted: true,
      isMerchantActive: true,
      isRecipientActive: true,
      currentlyDue: [],
      isVerified: true,
    });
  });

  describe("isDetailsSubmitted", () => {
    it("is true when the minimum deadline status is null", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: {
              summary: { minimum_deadline: { status: null } },
              entries: [],
            },
          }),
        ).isDetailsSubmitted,
      ).toBe(true);
    });

    it("is true when the minimum deadline status is eventually_due", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: {
              summary: { minimum_deadline: { status: "eventually_due" } },
              entries: [],
            },
          }),
        ).isDetailsSubmitted,
      ).toBe(true);
    });

    it.each(["currently_due", "past_due", "" as string])(
      "is false when the minimum deadline status is %s",
      (status) => {
        expect(
          deriveCreatorStripeAccount(
            buildAccount({
              requirements: {
                summary: { minimum_deadline: { status } },
                entries: [],
              },
            }),
          ).isDetailsSubmitted,
        ).toBe(false);
      },
    );

    it("is true when requirements is missing entirely", () => {
      expect(
        deriveCreatorStripeAccount(buildAccount({ requirements: undefined }))
          .isDetailsSubmitted,
      ).toBe(true);
    });

    it("is true when summary is missing", () => {
      expect(
        deriveCreatorStripeAccount(buildAccount({ requirements: {} }))
          .isDetailsSubmitted,
      ).toBe(true);
    });

    it("is true when minimum_deadline is missing", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({ requirements: { summary: {} } }),
        ).isDetailsSubmitted,
      ).toBe(true);
    });

    it("is true when the deadline status is undefined (coalesced to null)", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: { summary: { minimum_deadline: {} } },
          }),
        ).isDetailsSubmitted,
      ).toBe(true);
    });
  });

  describe("currentlyDue", () => {
    it("keeps only entries awaiting action from the user", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: {
              summary: { minimum_deadline: { status: null } },
              entries: [
                {
                  awaiting_action_from: "user",
                  description: "external_account",
                },
                { awaiting_action_from: "stripe", description: "review" },
                { awaiting_action_from: "user", description: "individual.dob" },
              ],
            },
          }),
        ).currentlyDue,
      ).toEqual(["external_account", "individual.dob"]);
    });

    it("is empty when no entry awaits the user", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: {
              summary: { minimum_deadline: { status: null } },
              entries: [
                { awaiting_action_from: "stripe", description: "review" },
                { awaiting_action_from: undefined, description: "noise" },
              ],
            },
          }),
        ).currentlyDue,
      ).toEqual([]);
    });

    it("is empty when entries is missing", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: { summary: { minimum_deadline: { status: null } } },
          }),
        ).currentlyDue,
      ).toEqual([]);
    });

    it("is empty when requirements is missing", () => {
      expect(
        deriveCreatorStripeAccount(buildAccount({ requirements: undefined }))
          .currentlyDue,
      ).toEqual([]);
    });

    it("keeps a null description for a user entry (the entry still counts)", () => {
      const out = deriveCreatorStripeAccount(
        buildAccount({
          requirements: {
            summary: { minimum_deadline: { status: null } },
            entries: [{ awaiting_action_from: "user", description: null }],
          },
        }),
      );
      expect(out.currentlyDue).toEqual([null]);
      expect(out.isVerified).toBe(true);
    });
  });

  describe("capability status", () => {
    it("requires merchant.card_payments to be exactly 'active'", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            configuration: {
              merchant: {
                capabilities: { card_payments: { status: "pending" } },
              },
              recipient: {
                capabilities: {
                  stripe_balance: { stripe_transfers: { status: "active" } },
                },
              },
            },
          }),
        ),
      ).toMatchObject({
        isMerchantActive: false,
        isRecipientActive: true,
        isVerified: false,
      });
    });

    it("requires recipient.stripe_balance.stripe_transfers to be exactly 'active'", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            configuration: {
              merchant: {
                capabilities: { card_payments: { status: "active" } },
              },
              recipient: {
                capabilities: {
                  stripe_balance: {
                    stripe_transfers: { status: "unsupported" },
                  },
                },
              },
            },
          }),
        ),
      ).toMatchObject({
        isMerchantActive: true,
        isRecipientActive: false,
        isVerified: false,
      });
    });

    it.each([
      ["configuration missing", { configuration: undefined }],
      ["configuration empty", { configuration: {} }],
      ["merchant missing", { configuration: { recipient: {} } }],
      [
        "merchant capabilities missing",
        { configuration: { merchant: {}, recipient: {} } },
      ],
      [
        "card_payments missing",
        { configuration: { merchant: { capabilities: {} }, recipient: {} } },
      ],
      [
        "recipient capabilities missing",
        { configuration: { merchant: {}, recipient: { capabilities: {} } } },
      ],
      [
        "stripe_balance missing",
        {
          configuration: {
            merchant: {},
            recipient: { capabilities: { stripe_balance: {} } },
          },
        },
      ],
    ])("treats %s as inactive rather than throwing", (_name, overrides) => {
      const out = deriveCreatorStripeAccount(buildAccount(overrides));
      expect(out.isMerchantActive).toBe(false);
      expect(out.isRecipientActive).toBe(false);
      expect(out.isVerified).toBe(false);
    });

    it("is not verified when both capabilities are inactive", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            configuration: {
              merchant: {
                capabilities: { card_payments: { status: "inactive" } },
              },
              recipient: {
                capabilities: {
                  stripe_balance: { stripe_transfers: { status: "inactive" } },
                },
              },
            },
          }),
        ),
      ).toMatchObject({
        isMerchantActive: false,
        isRecipientActive: false,
        isVerified: false,
      });
    });
  });

  describe("isVerified", () => {
    it("is false when a user-actionable requirement is outstanding", () => {
      const out = deriveCreatorStripeAccount(
        buildAccount({
          requirements: {
            summary: { minimum_deadline: { status: "currently_due" } },
            entries: [
              { awaiting_action_from: "user", description: "external_account" },
            ],
          },
        }),
      );
      expect(out.currentlyDue).toEqual(["external_account"]);
      expect(out.isVerified).toBe(false);
    });

    it("stays true when only Stripe-side entries remain", () => {
      expect(
        deriveCreatorStripeAccount(
          buildAccount({
            requirements: {
              summary: { minimum_deadline: { status: "currently_due" } },
              entries: [
                { awaiting_action_from: "stripe", description: "review" },
              ],
            },
          }),
        ),
      ).toMatchObject({ isDetailsSubmitted: false, isVerified: true });
    });

    it("ignores empty-string descriptions when deciding verification", () => {
      const out = deriveCreatorStripeAccount(
        buildAccount({
          requirements: {
            summary: { minimum_deadline: { status: null } },
            entries: [{ awaiting_action_from: "user", description: "" }],
          },
        }),
      );
      expect(out.currentlyDue).toEqual([""]);
      expect(out.isVerified).toBe(true);
    });
  });

  it("returns exactly the five derived fields", () => {
    expect(
      Object.keys(deriveCreatorStripeAccount(buildAccount())).sort(),
    ).toEqual([
      "currentlyDue",
      "isDetailsSubmitted",
      "isMerchantActive",
      "isRecipientActive",
      "isVerified",
    ]);
  });
});
