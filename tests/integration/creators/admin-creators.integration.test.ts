import { describe, expect, it, vi } from "vitest";
import { adminAddCreatorAction } from "@/features/creators/actions/admin-add-creator";
import { adminUpdateCreatorChannelsAction } from "@/features/creators/actions/admin-update-creator-channels";
import { adminUpdateCreatorSettingsAction } from "@/features/creators/actions/admin-update-creator-settings";
import { getOwedPayoutsForCreator } from "@/features/creators/db";
import { email } from "@/lib/email";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import {
  seedChannel,
  seedCreator,
  seedPayoutScenario,
} from "../../helpers/seed";
import { captureLogs } from "../logs";
import { fake } from "../stripe";
import { invitationLinks } from "../team/scenario";

const EMAIL = "jo@devletters.io";

async function addCreator(email: string) {
  try {
    return {
      organizationId: null,
      result: await adminAddCreatorAction({ email }),
    };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    const match = /;\/admin\/creators\/([0-9a-f]{24});/.exec(digest);
    if (!match) throw error;
    return { organizationId: match[1], result: undefined };
  }
}

async function channelsOf(creatorId: string) {
  return await prisma.channel.findMany({
    where: { creatorId },
    select: {
      id: true,
      platform: true,
      handle: true,
      url: true,
      followerCount: true,
    },
    orderBy: { handle: "asc" },
  });
}

describe("adminAddCreatorAction", () => {
  it("creates the owner, an organization named after the email and a bare creator, and invites them", async () => {
    const logged = captureLogs();

    const { organizationId } = await addCreator(EMAIL);

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
      include: { creator: true, members: { include: { user: true } } },
    });
    expect(organization).toMatchObject({
      name: EMAIL,
      slug: "jo-devletters-io",
      creator: { stripeAccountId: null, stripeVerified: false },
    });
    expect(organization.members).toEqual([
      expect.objectContaining({
        role: "owner",
        user: expect.objectContaining({
          email: EMAIL,
          name: EMAIL,
          role: "user",
        }),
      }),
    ]);
    expect(await invitationLinks(EMAIL)).toBe(1);
    expect(logged()).not.toContain(EMAIL);
  });

  it("emails a set-password link that falls back to the expired-invitation page", async () => {
    const send = vi.spyOn(email, "send").mockResolvedValue(undefined);

    await addCreator(EMAIL);

    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0][0];
    expect(sent.to).toBe(EMAIL);
    const link = new URL(
      /href="([^"]+)"/.exec(sent.html)?.[1].replaceAll("&amp;", "&") ?? "",
    );
    expect(link.searchParams.get("callbackURL")).toBe("/set-password");
    expect(link.searchParams.get("errorCallbackURL")).toBe(
      "/invitation-expired?email=jo%40devletters.io",
    );
  });

  it("shortens a long email to fit the organization name limit", async () => {
    const long = `${"a".repeat(64)}@${"b".repeat(60)}.io`;

    const { organizationId } = await addCreator(long);

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
    });
    expect(organization.name).toBe(long.slice(0, 120));
  });

  it("suffixes the slug when the email slug is taken", async () => {
    await prisma.organization.create({
      data: { name: "Taken", slug: "jo-devletters-io", createdAt: new Date() },
    });

    const { organizationId } = await addCreator(EMAIL);

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId ?? "" },
    });
    expect(organization.slug).toBe("jo-devletters-io-2");
  });

  it("rejects a duplicate email inline and creates nothing", async () => {
    await addCreator(EMAIL);
    const organizations = await prisma.organization.count();

    const { result } = await addCreator(EMAIL);

    expect(result?.validationErrors).toEqual({
      email: { _errors: ["An account with this email already exists."] },
    });
    expect(await prisma.organization.count()).toBe(organizations);
    expect(await prisma.creator.count()).toBe(1);
    expect(await invitationLinks(EMAIL)).toBe(1);
  });

  it("rejects an invalid email", async () => {
    const { result } = await addCreator("not-an-email");

    expect(result).toHaveProperty("validationErrors");
    expect(await prisma.creator.count()).toBe(0);
  });

  it("refuses non-admins", async () => {
    setActor({ role: "user" });

    const { result } = await addCreator(EMAIL);

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
  });
});

describe("adminUpdateCreatorChannelsAction", () => {
  async function creatorWithChannels() {
    const creator = await seedCreator({ channels: [] });
    const keep = await seedChannel(creator.creatorId, {
      platform: "substack",
      handle: "keep",
    });
    const drop = await seedChannel(creator.creatorId, {
      platform: "youtube",
      handle: "drop",
    });
    return { ...creator, keepId: keep.channelId, dropId: drop.channelId };
  }

  it("deletes dropped channels, updates kept ones and creates new ones", async () => {
    const creator = await creatorWithChannels();
    const other = await seedCreator({
      channels: [{ platform: "youtube", handle: "@other" }],
    });

    const result = await adminUpdateCreatorChannelsAction({
      organizationId: creator.organizationId,
      channels: [
        {
          id: creator.keepId,
          platform: "substack",
          handle: "nova",
          followerCount: 50,
        },
        { platform: "twitter", handle: "@nova" },
      ],
    });

    expect(result).toEqual({ data: { success: true } });
    const channels = await channelsOf(creator.creatorId);
    expect(channels).toEqual([
      {
        id: expect.any(String),
        platform: "twitter",
        handle: "@nova",
        url: "https://x.com/nova",
        followerCount: null,
      },
      {
        id: creator.keepId,
        platform: "substack",
        handle: "nova",
        url: "https://nova.substack.com",
        followerCount: 50,
      },
    ]);
    expect(await channelsOf(other.creatorId)).toHaveLength(1);
  });

  it("removes every channel when the list is empty", async () => {
    const creator = await creatorWithChannels();

    await adminUpdateCreatorChannelsAction({
      organizationId: creator.organizationId,
      channels: [],
    });

    expect(await channelsOf(creator.creatorId)).toEqual([]);
  });

  it("never touches a channel of another creator", async () => {
    const creator = await creatorWithChannels();
    const other = await seedCreator({ channels: [] });
    const foreign = await seedChannel(other.creatorId, {
      platform: "youtube",
      handle: "foreign",
    });

    await adminUpdateCreatorChannelsAction({
      organizationId: creator.organizationId,
      channels: [
        { id: creator.keepId, platform: "substack", handle: "keep" },
        { id: creator.dropId, platform: "youtube", handle: "drop" },
        { id: foreign.channelId, platform: "youtube", handle: "hijacked" },
      ],
    });

    expect(await channelsOf(other.creatorId)).toEqual([
      expect.objectContaining({ id: foreign.channelId, handle: "foreign" }),
    ]);
    expect(await channelsOf(creator.creatorId)).toHaveLength(2);
  });

  it.each([
    [
      "derives the url from the platform and handle",
      { platform: "youtube", handle: "nova", url: "https://example.com/wrong" },
      "https://youtube.com/@nova",
    ],
    [
      "keeps the url of an other platform",
      { platform: "other", handle: "nova", url: "https://nova.example.com" },
      "https://nova.example.com",
    ],
    [
      "stores no url for an other platform without one",
      { platform: "other", handle: "nova", url: "" },
      null,
    ],
  ] as const)("%s", async (_, channel, url) => {
    const creator = await seedCreator({ channels: [] });

    await adminUpdateCreatorChannelsAction({
      organizationId: creator.organizationId,
      channels: [channel],
    });

    expect(await channelsOf(creator.creatorId)).toEqual([
      expect.objectContaining({ url, followerCount: null }),
    ]);
  });

  it("rejects an unknown creator", async () => {
    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "000000000000000000000000",
      channels: [{ platform: "twitter", handle: "@nova" }],
    });

    expect(result).toEqual({ serverError: "Creator not found" });
    expect(await prisma.channel.count()).toBe(0);
  });

  it("refuses non-admins", async () => {
    const creator = await creatorWithChannels();
    setActor({ role: "user" });

    const result = await adminUpdateCreatorChannelsAction({
      organizationId: creator.organizationId,
      channels: [],
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await channelsOf(creator.creatorId)).toHaveLength(2);
  });
});

describe("adminUpdateCreatorSettingsAction", () => {
  it.each(["manual", "auto"] as const)(
    "sets the payout mode to %s",
    async (payoutMode) => {
      const creator = await seedCreator();
      const other = await seedCreator();
      await prisma.creator.update({
        where: { id: creator.creatorId },
        data: { payoutMode: payoutMode === "auto" ? "manual" : "auto" },
      });
      const otherBefore = await prisma.creator.findUniqueOrThrow({
        where: { id: other.creatorId },
      });

      const result = await adminUpdateCreatorSettingsAction({
        organizationId: creator.organizationId,
        payoutMode,
      });

      expect(result).toEqual({ data: { success: true } });
      expect(
        (
          await prisma.creator.findUniqueOrThrow({
            where: { id: creator.creatorId },
          })
        ).payoutMode,
      ).toBe(payoutMode);
      expect(
        await prisma.creator.findUniqueOrThrow({
          where: { id: other.creatorId },
        }),
      ).toEqual(otherBefore);
    },
  );

  it("rejects an unknown creator", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "000000000000000000000000",
      payoutMode: "manual",
    });

    expect(result).toEqual({ serverError: "Creator not found" });
  });

  it.each([
    ["an unsupported payout mode", { payoutMode: "weekly" }],
    ["a missing organization id", { payoutMode: "auto" }],
  ])("rejects %s", async (_, input) => {
    const creator = await seedCreator();

    const result = await adminUpdateCreatorSettingsAction({
      ...(input.payoutMode === "weekly"
        ? { organizationId: creator.organizationId }
        : {}),
      ...input,
    } as never);

    expect(result).toHaveProperty("validationErrors");
  });

  it("refuses non-admins", async () => {
    const creator = await seedCreator();
    setActor({ role: "user" });

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: creator.organizationId,
      payoutMode: "manual",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
  });
});

describe("getOwedPayoutsForCreator", () => {
  async function releasedClaim(payoutId: string) {
    await prisma.payout.update({
      where: { id: payoutId },
      data: { stripeTransferId: null },
    });
  }

  it("lists only the creator's untransferred payouts on campaigns with a paid invoice", async () => {
    const owed = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
      amountCents: 40_000,
    });
    const creator = owed.creator;
    const transferred = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
      creator,
    });
    const unpaid = await seedPayoutScenario(fake.client, {
      invoiceStatus: "open",
      creator,
    });
    const otherCreator = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
    });
    await releasedClaim(owed.payoutId);
    await prisma.payout.update({
      where: { id: transferred.payoutId },
      data: { stripeTransferId: "tr_transferred" },
    });
    await releasedClaim(unpaid.payoutId);
    await releasedClaim(otherCreator.payoutId);

    expect(await getOwedPayoutsForCreator(creator.creatorId)).toEqual([
      {
        currency: "EUR",
        lineItem: { amount: 40_000, creatorId: creator.creatorId },
      },
    ]);
  });

  it.fails("lists a payout that was never claimed (#912)", async () => {
    const owed = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
    });

    expect(await getOwedPayoutsForCreator(owed.creator.creatorId)).toHaveLength(
      1,
    );
  });
});
