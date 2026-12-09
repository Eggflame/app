import { afterEach, describe, expect, it, vi } from "vitest";
import { completeOnboardingAction } from "@/features/creator-app/actions/complete-onboarding";
import type { CompleteOnboardingInput } from "@/features/creator-app/onboarding-schema";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { signInAsMember } from "../members";
import {
  adminJoins,
  channelsOf,
  creatorRow,
  organizationName,
  signedInCreator,
} from "./scenario";

const input: CompleteOnboardingInput = {
  creatorName: "Sam Streams",
  yourName: "Sam Rivera",
  country: "NL",
  selfBillingAccepted: true,
  channels: [
    { platform: "youtube", handle: "samstreams", url: "" },
    { platform: "youtube", handle: "samshorts", url: "" },
  ],
};

const AGREED = new Date("2026-01-15T09:00:00Z");

async function newCreator(
  options: { stripeAccountId?: string; selfBillingAgreedAt?: Date } = {},
) {
  return await signedInCreator({
    name: "Signup Creator",
    taxCountry: "DE",
    stripeAccountId: options.stripeAccountId ?? null,
    selfBillingAgreedAt: options.selfBillingAgreedAt ?? null,
    channels: [{ platform: "instagram", handle: "old.handle" }],
  });
}

async function userName(userId: string) {
  return (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).name;
}

async function handles(creatorId: string) {
  return (await channelsOf(creatorId)).map((channel) => channel.handle);
}

describe("completeOnboardingAction", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves the creator name, country, agreement and channels, and renames the user", async () => {
    const own = await newCreator();
    const other = await seedCreator({
      name: "Kim Clips",
      taxCountry: "DE",
      selfBillingAgreedAt: null,
      channels: [{ platform: "youtube", handle: "kim" }],
    });

    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ data: undefined });
    expect(await organizationName(own.organizationId)).toBe("Sam Streams");
    expect(await userName(own.member.userId)).toBe("Sam Rivera");
    expect(await creatorRow(own.creatorId)).toMatchObject({
      taxCountry: "NL",
      selfBillingAgreedAt: expect.any(Date),
    });
    expect(await channelsOf(own.creatorId)).toEqual([
      {
        id: expect.any(String),
        platform: "youtube",
        handle: "samstreams",
        url: "https://youtube.com/@samstreams",
        followerCount: null,
      },
      {
        id: expect.any(String),
        platform: "youtube",
        handle: "samshorts",
        url: "https://youtube.com/@samshorts",
        followerCount: null,
      },
    ]);
    expect(await organizationName(other.organizationId)).toBe("Kim Clips");
    expect(await creatorRow(other.creatorId)).toMatchObject({
      taxCountry: "DE",
      selfBillingAgreedAt: null,
    });
    expect(await handles(other.creatorId)).toEqual(["kim"]);
  });

  it("stamps the agreement date on the server when the creator accepts", async () => {
    const own = await newCreator();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));

    await completeOnboardingAction(input);

    expect((await creatorRow(own.creatorId)).selfBillingAgreedAt).toEqual(
      new Date("2026-12-03T10:00:00Z"),
    );
  });

  it("replaces the channels instead of duplicating them on a repeat", async () => {
    const own = await newCreator();

    await completeOnboardingAction(input);
    await completeOnboardingAction(input);

    expect(await handles(own.creatorId)).toEqual(["samstreams", "samshorts"]);
  });

  it("trims names before saving", async () => {
    const own = await newCreator();

    await completeOnboardingAction({
      ...input,
      creatorName: "  Sam Streams ",
      yourName: " Sam Rivera  ",
    });

    expect(await organizationName(own.organizationId)).toBe("Sam Streams");
    expect(await userName(own.member.userId)).toBe("Sam Rivera");
  });

  it.each([
    ["a blank creator name", { creatorName: "  " }],
    ["a blank own name", { yourName: "  " }],
    ["a country Stripe does not support", { country: "XX" }],
    ["no self-billing acceptance", { selfBillingAccepted: undefined }],
    ["a declined self-billing agreement", { selfBillingAccepted: false }],
    ["no channels", { channels: [] }],
    [
      "a channel without a handle",
      { channels: [{ platform: "youtube", handle: "", url: "" }] },
    ],
  ])("rejects %s without writing", async (_, override) => {
    const own = await newCreator();
    const nameBefore = await userName(own.member.userId);

    const result = await completeOnboardingAction({
      ...input,
      ...override,
    } as CompleteOnboardingInput);

    expect(result).toHaveProperty("validationErrors");
    expect(await organizationName(own.organizationId)).toBe("Signup Creator");
    expect(await userName(own.member.userId)).toBe(nameBefore);
    expect(await creatorRow(own.creatorId)).toMatchObject({
      taxCountry: "DE",
      selfBillingAgreedAt: null,
    });
    expect(await handles(own.creatorId)).toEqual(["old.handle"]);
  });

  it("a creator with a Stripe account keeps their tax country", async () => {
    const own = await newCreator({
      stripeAccountId: "acct_seeded",
      selfBillingAgreedAt: AGREED,
    });

    const result = await completeOnboardingAction({ ...input, country: "NL" });

    expect(result).toEqual({ data: undefined });
    expect((await creatorRow(own.creatorId)).taxCountry).toBe("DE");
    expect(await organizationName(own.organizationId)).toBe("Sam Streams");
  });

  it.each([
    ["with", "acct_seeded"],
    ["without", undefined],
  ])(
    "re-running onboarding keeps the first self-billing agreement date (%s a Stripe account)",
    async (_, stripeAccountId) => {
      const own = await newCreator({
        stripeAccountId,
        selfBillingAgreedAt: AGREED,
      });

      const result = await completeOnboardingAction(input);

      expect(result).toEqual({ data: undefined });
      expect((await creatorRow(own.creatorId)).selfBillingAgreedAt).toEqual(
        AGREED,
      );
    },
  );

  it("rejects an admin", async () => {
    const creator = await seedCreator({ name: "Kim Clips" });
    await adminJoins(creator.organizationId);

    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationName(creator.organizationId)).toBe("Kim Clips");
  });

  it("rejects a member whose organization owns no creator", async () => {
    const brand = await seedBrand({ name: "Acme Snacks" });
    const member = await signInAsMember(brand.organizationId);
    const nameBefore = await userName(member.userId);

    const result = await completeOnboardingAction(input);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationName(brand.organizationId)).toBe("Acme Snacks");
    expect(await userName(member.userId)).toBe(nameBefore);
  });
});
