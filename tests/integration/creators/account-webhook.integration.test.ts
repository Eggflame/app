import { describe, expect, it } from "vitest";
import { captureLogs } from "../logs";
import { fake } from "../stripe";
import {
  account,
  creator,
  creatorWithAccount,
  deliverAccountEvent,
} from "./scenario";

const GET_ACCOUNT = "GET /v2/core/accounts/:id";

describe("Connect account events", () => {
  it("mirrors verification, currency, tax country and ID types onto the creator", async () => {
    const seeded = await creatorWithAccount({
      verified: true,
      country: "gb",
      businessIdNumberTypes: ["gb_crn"],
      individualIdNumberTypes: ["gb_nino"],
    });
    const other = await creatorWithAccount({ verified: true });

    const status = await deliverAccountEvent(seeded.stripeAccountId);

    expect(status).toBe(200);
    expect(await creator(seeded.creatorId)).toMatchObject({
      stripeVerified: true,
      currency: "GBP",
      taxCountry: "GB",
      taxIdTypes: ["gb_crn", "gb_nino"],
    });
    expect(await creator(other.creatorId)).toMatchObject({
      stripeVerified: false,
      currency: "EUR",
    });
  });

  it.each([
    "v2.core.account[configuration.merchant].capability_status_updated",
    "v2.core.account[configuration.recipient].capability_status_updated",
    "v2.core.account[requirements].updated",
    "v2.core.account[identity].updated",
    "v2.core.account[defaults].updated",
  ] as const)("resyncs the creator on %s", async (type) => {
    const seeded = await creatorWithAccount({ verified: true });

    await deliverAccountEvent(seeded.stripeAccountId, type);

    expect((await creator(seeded.creatorId)).stripeVerified).toBe(true);
  });

  it("puts the individual ID types after the business ones", async () => {
    const seeded = await creatorWithAccount({
      individualIdNumberTypes: ["de_stn"],
    });

    await deliverAccountEvent(seeded.stripeAccountId);

    expect((await creator(seeded.creatorId)).taxIdTypes).toEqual(["de_stn"]);
  });

  it.each([
    ["the merchant capability is not active", { merchantStatus: "pending" }],
    ["the recipient capability is not active", { recipientStatus: "pending" }],
    [
      "the user still owes Stripe information",
      {
        requirementEntries: [
          { awaiting_action_from: "user", description: "id_document" },
        ],
        minimumDeadlineStatus: "currently_due",
      },
    ],
  ])("marks the creator unverified while %s", async (_, state) => {
    const seeded = await creatorWithAccount({ verified: true });
    await deliverAccountEvent(seeded.stripeAccountId);
    Object.assign(account(seeded.stripeAccountId), state);

    await deliverAccountEvent(seeded.stripeAccountId);

    expect((await creator(seeded.creatorId)).stripeVerified).toBe(false);
  });

  it.each([
    [
      "the only open requirement waits on Stripe",
      {
        requirementEntries: [
          { awaiting_action_from: "stripe", description: "review" },
        ],
        minimumDeadlineStatus: "currently_due",
      },
    ],
    [
      "the deadline is only eventually due",
      { requirementEntries: [], minimumDeadlineStatus: "eventually_due" },
    ],
  ])("keeps the creator verified when %s", async (_, state) => {
    const seeded = await creatorWithAccount({ verified: true });
    Object.assign(account(seeded.stripeAccountId), state);

    await deliverAccountEvent(seeded.stripeAccountId);

    expect((await creator(seeded.creatorId)).stripeVerified).toBe(true);
  });

  it("verifies the creator again once Stripe does", async () => {
    const seeded = await creatorWithAccount();
    await deliverAccountEvent(seeded.stripeAccountId);
    expect((await creator(seeded.creatorId)).stripeVerified).toBe(false);
    await fake.client.setAccountVerified(seeded.stripeAccountId);

    await deliverAccountEvent(seeded.stripeAccountId);

    expect((await creator(seeded.creatorId)).stripeVerified).toBe(true);
  });

  it.each([
    ["an empty default currency", ""],
    ["no default currency", undefined],
  ])(
    "keeps the creator's currency when the account has %s",
    async (_, currency) => {
      const seeded = await creatorWithAccount({ verified: true });
      account(seeded.stripeAccountId).currency = currency as string;

      await deliverAccountEvent(seeded.stripeAccountId);

      expect(await creator(seeded.creatorId)).toMatchObject({
        currency: "EUR",
        stripeVerified: true,
      });
    },
  );

  it("writes nothing when the account has not changed", async () => {
    const seeded = await creatorWithAccount({
      verified: true,
      businessIdNumberTypes: ["de_hrn", "de_vat"],
    });
    await deliverAccountEvent(seeded.stripeAccountId);
    const before = await creator(seeded.creatorId);

    await deliverAccountEvent(seeded.stripeAccountId);

    expect(await creator(seeded.creatorId)).toEqual(before);
  });

  it("writes the change when only the ID types changed", async () => {
    const seeded = await creatorWithAccount({
      verified: true,
      businessIdNumberTypes: ["de_hrn"],
    });
    await deliverAccountEvent(seeded.stripeAccountId);
    account(seeded.stripeAccountId).businessIdNumberTypes = ["de_vat"];

    await deliverAccountEvent(seeded.stripeAccountId);

    expect((await creator(seeded.creatorId)).taxIdTypes).toEqual(["de_vat"]);
  });

  it("ignores an account that belongs to no creator", async () => {
    const bystander = await creatorWithAccount({ verified: true });
    const before = await creator(bystander.creatorId);
    const stripeAccountId = await fake.client.seedConnectAccount({
      verified: true,
    });
    const logged = captureLogs();

    const status = await deliverAccountEvent(stripeAccountId);

    expect(status).toBe(200);
    expect(fake.services.requests(GET_ACCOUNT)).toEqual([]);
    expect(await creator(bystander.creatorId)).toEqual(before);
    expect(logged()).toContain(
      "Received Stripe account event for unknown creator",
    );
    expect(logged()).toContain(stripeAccountId);
  });

  it("fails so Stripe retries when the account cannot be read", async () => {
    const seeded = await creatorWithAccount({ verified: true });
    const before = await creator(seeded.creatorId);
    fake.services.failNext(GET_ACCOUNT);

    const status = await deliverAccountEvent(seeded.stripeAccountId);

    expect(status).toBe(500);
    expect(await creator(seeded.creatorId)).toEqual(before);
  });
});
