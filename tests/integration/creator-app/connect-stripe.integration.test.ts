import { describe, expect, it } from "vitest";
import { connectStripeAction } from "@/features/creator-app/actions/connect-stripe";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { account } from "../creators/scenario";
import { captureLogs } from "../logs";
import { signInAsMember } from "../members";
import { fake } from "../stripe";
import { adminJoins, creatorRow, signedInCreator } from "./scenario";

const CREATE_ACCOUNT = "POST /v2/core/accounts";
const CREATE_LINK = "POST /v2/core/account_links";
const CREATOR_HOME = "http://127.0.0.1:3000/creator";

describe("connectStripeAction", () => {
  it("creates one account for the creator, stores it and returns an onboarding link back to the creator home", async () => {
    const own = await signedInCreator({
      name: "Sam Streams",
      taxCountry: "NL",
      stripeAccountId: null,
    });
    const other = await seedCreator({ stripeAccountId: null });

    const result = await connectStripeAction();

    const stored = (await creatorRow(own.creatorId)).stripeAccountId;
    expect(stored).toEqual(expect.any(String));
    expect(result).toEqual({
      data: { url: `https://fake.stripe.local/setup/e/${stored}` },
    });
    expect(fake.services.requests(CREATE_ACCOUNT)).toHaveLength(1);
    expect(account(stored as string)).toMatchObject({
      country: "nl",
      contact_email: own.member.email,
      display_name: "Sam Streams",
      metadata: { organizationId: own.organizationId },
    });
    expect(fake.services.lastRequest(CREATE_LINK)?.json).toMatchObject({
      account: stored,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          return_url: CREATOR_HOME,
          refresh_url: CREATOR_HOME,
        },
      },
    });
    expect((await creatorRow(other.creatorId)).stripeAccountId).toBeNull();
  });

  it("only mints a new link on a repeat call", async () => {
    const own = await signedInCreator({
      taxCountry: "NL",
      stripeAccountId: null,
    });
    await connectStripeAction();
    const first = (await creatorRow(own.creatorId)).stripeAccountId;

    const result = await connectStripeAction();

    expect(fake.services.requests(CREATE_ACCOUNT)).toHaveLength(1);
    expect(fake.services.requests(CREATE_LINK)).toHaveLength(2);
    expect((await creatorRow(own.creatorId)).stripeAccountId).toBe(first);
    expect(result).toEqual({
      data: { url: `https://fake.stripe.local/setup/e/${first}` },
    });
  });

  it("a retried Stripe connect makes one connected account per creator", async () => {
    const own = await signedInCreator({
      taxCountry: "NL",
      stripeAccountId: null,
    });
    await connectStripeAction();
    const first = (await creatorRow(own.creatorId)).stripeAccountId;
    await prisma.creator.update({
      where: { id: own.creatorId },
      data: { stripeAccountId: null },
    });

    const result = await connectStripeAction();

    expect(result).toEqual({
      data: { url: `https://fake.stripe.local/setup/e/${first}` },
    });
    expect((await creatorRow(own.creatorId)).stripeAccountId).toBe(first);
    expect(fake.services.stripe.store.accounts.size).toBe(1);
    expect(
      fake.services.requests(CREATE_ACCOUNT).map((r) => r.idempotencyKey),
    ).toEqual([
      `creator-${own.creatorId}-account`,
      `creator-${own.creatorId}-account`,
    ]);
  });

  it("a second Connect start gets a fresh onboarding link", async () => {
    const own = await signedInCreator({
      taxCountry: "NL",
      stripeAccountId: null,
    });

    await connectStripeAction();
    await connectStripeAction();

    const links = fake.services.requests(CREATE_LINK);
    expect(links.map((r) => r.status)).toEqual([200, 200]);
    const keys = links.map((r) => r.idempotencyKey);
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys).not.toContainEqual(expect.stringContaining(own.creatorId));
  });

  it("mints a link for an account that already exists without creating one", async () => {
    const stripeAccountId = await fake.client.seedConnectAccount({});
    await signedInCreator({ stripeAccountId });

    const result = await connectStripeAction();

    expect(result).toEqual({
      data: { url: `https://fake.stripe.local/setup/e/${stripeAccountId}` },
    });
    expect(fake.services.requests(CREATE_ACCOUNT)).toHaveLength(0);
  });

  it("errors without touching Stripe when the creator has no country", async () => {
    const own = await signedInCreator({ stripeAccountId: null });
    await prisma.creator.update({
      where: { id: own.creatorId },
      data: { taxCountry: null },
    });

    const result = await connectStripeAction();

    expect(result).toEqual({
      serverError: "Your country is missing. Add it in Settings first.",
    });
    expect(fake.services.requests()).toHaveLength(0);
  });

  it("keeps the stored account when minting the link fails", async () => {
    const own = await signedInCreator({
      taxCountry: "NL",
      stripeAccountId: null,
    });
    fake.services.failNext(CREATE_LINK, { status: 500 });

    const result = await connectStripeAction();

    expect(result).toEqual({
      serverError: "Could not reach Stripe. Please try again.",
    });
    const stored = (await creatorRow(own.creatorId)).stripeAccountId;
    expect(stored).toEqual(expect.any(String));
    expect(account(stored as string)).toBeDefined();
  });

  it("stores no account and logs no email when creating the account fails", async () => {
    const own = await signedInCreator({
      taxCountry: "NL",
      stripeAccountId: null,
    });
    const logs = captureLogs();
    fake.services.failNext(CREATE_ACCOUNT, { status: 500 });

    const result = await connectStripeAction();

    expect(result).toEqual({
      serverError: "Could not reach Stripe. Please try again.",
    });
    expect((await creatorRow(own.creatorId)).stripeAccountId).toBeNull();
    expect(fake.services.requests(CREATE_LINK)).toHaveLength(0);
    const written = logs();
    expect(written).toContain("Failed to create Stripe account");
    expect(written).not.toContain(own.member.email);
  });

  it("rejects an admin", async () => {
    const creator = await seedCreator({ stripeAccountId: null });
    await adminJoins(creator.organizationId);

    const result = await connectStripeAction();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(fake.services.requests()).toHaveLength(0);
    expect((await creatorRow(creator.creatorId)).stripeAccountId).toBeNull();
  });

  it("rejects a member whose organization owns no creator", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await connectStripeAction();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(fake.services.requests()).toHaveLength(0);
  });
});
