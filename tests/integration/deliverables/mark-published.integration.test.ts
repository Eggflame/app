import { describe, expect, it } from "vitest";
import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions/admin-mark-deliverable-published";
import type {
  CampaignStatus,
  ChannelPlatform,
} from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import { seedCreator } from "../../helpers/seed";
import {
  allDeliverables,
  campaignWithDeliverables,
  deliverableRow,
  LOCKED_MESSAGE,
  MISSING_ID,
} from "./scenario";

const ORIGINALLY_PUBLISHED_AT = new Date("2026-01-02T08:00:00.000Z");

async function deliverableWithChannels(
  platforms: ChannelPlatform[],
  status: CampaignStatus = "active",
  options: { archived?: boolean } = {},
) {
  const seeded = await campaignWithDeliverables(status, {
    ...options,
    creator: {
      channels: platforms.map((platform, index) => ({
        platform,
        handle: `@seed-${platform}-${index}`,
      })),
    },
  });
  const channels = await prisma.channel.findMany({
    where: { creatorId: seeded.creator.creatorId },
    orderBy: { handle: "asc" },
    select: { id: true, platform: true, handle: true },
  });
  const channelIds = platforms.map(
    (platform, index) =>
      channels.find(
        (channel) => channel.handle === `@seed-${platform}-${index}`,
      )?.id as string,
  );
  const [deliverableId, siblingId] = seeded.deliverableIds;
  return { ...seeded, deliverableId, siblingId, channelIds };
}

async function alreadyPublished(
  deliverableId: string,
  channelId: string,
  publishedUrl = "https://www.youtube.com/watch?v=first",
) {
  await prisma.deliverable.update({
    where: { id: deliverableId },
    data: { publishedUrl, publishedAt: ORIGINALLY_PUBLISHED_AT, channelId },
  });
}

describe("adminMarkDeliverablePublishedAction", () => {
  it("writes url, time and channel to only this deliverable and keeps its sign-off status", async () => {
    const { deliverableId, siblingId, channelIds } =
      await deliverableWithChannels(["youtube"]);
    const siblingBefore = await deliverableRow(siblingId);
    const before = Date.now();

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: channelIds[0],
    });

    const row = await deliverableRow(deliverableId);
    expect(row.publishedAt?.getTime()).toBeGreaterThanOrEqual(before);
    expect(row.publishedAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect(row).toMatchObject({
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: channelIds[0],
      status: "pending",
    });
    expect(result).toEqual({
      data: {
        deliverableId,
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAt: row.publishedAt,
        channelId: channelIds[0],
      },
    });
    expect(await deliverableRow(siblingId)).toEqual(siblingBefore);
  });

  it("records publication that arrives after the campaign completed", async () => {
    const { deliverableId, channelIds } = await deliverableWithChannels(
      ["youtube"],
      "completed",
    );

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: channelIds[0],
    });

    expect(result.data).toMatchObject({ channelId: channelIds[0] });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: channelIds[0],
    });
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: MISSING_ID,
      publishedUrl: "https://youtube.com/watch?v=1",
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });

  it.each(["draft", "cancelled"] as const)(
    "refuses to record publication on a %s campaign",
    async (status) => {
      const { deliverableId } = await deliverableWithChannels(
        ["youtube"],
        status,
      );
      const before = await allDeliverables();

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId,
        publishedUrl: "https://youtube.com/watch?v=1",
      });

      expect(result).toEqual({
        serverError:
          "Publication can only be recorded while the campaign is active or completed.",
      });
      expect(await allDeliverables()).toEqual(before);
    },
  );

  it.each(["active", "completed"] as const)(
    "refuses to record publication on an archived %s campaign",
    async (status) => {
      const { deliverableId } = await deliverableWithChannels(
        ["youtube"],
        status,
        { archived: true },
      );
      const before = await allDeliverables();

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId,
        publishedUrl: "https://youtube.com/watch?v=1",
      });

      expect(result).toEqual({ serverError: LOCKED_MESSAGE });
      expect(await allDeliverables()).toEqual(before);
    },
  );

  it.each([
    ["https://youtu.be/1", ["instagram", "youtube"], 1],
    ["https://www.instagram.com/p/abc", ["youtube", "instagram"], 1],
    ["https://m.youtube.com/watch?v=1", ["youtube", "tiktok"], 0],
    ["https://example.substack.com/p/hello", ["youtube", "substack"], 1],
  ] as const)(
    "resolves the channel from %s on a first save",
    async (publishedUrl, platforms, expected) => {
      const { deliverableId, channelIds } = await deliverableWithChannels([
        ...platforms,
      ]);

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId,
        publishedUrl,
      });

      expect(result.data).toMatchObject({
        publishedUrl,
        channelId: channelIds[expected],
      });
      expect(await deliverableRow(deliverableId)).toMatchObject({
        publishedUrl,
        channelId: channelIds[expected],
      });
    },
  );

  it.each([
    ["no channel matches", ["instagram"]],
    ["several channels match", ["youtube", "youtube"]],
  ] as const)(
    "asks for a channel on a first save when %s",
    async (_case, platforms) => {
      const { deliverableId } = await deliverableWithChannels([...platforms]);
      const before = await allDeliverables();

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId,
        publishedUrl: "https://youtube.com/watch?v=1",
      });

      expect(result).toEqual({ serverError: "Pick a channel for this post" });
      expect(await allDeliverables()).toEqual(before);
    },
  );

  it("asks for a channel on a first save when the creator has none", async () => {
    const { deliverableId } = await deliverableWithChannels([]);
    const before = await allDeliverables();

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://youtube.com/watch?v=1",
    });

    expect(result).toEqual({ serverError: "Pick a channel for this post" });
    expect(await allDeliverables()).toEqual(before);
  });

  it("prefers the picked channel over the resolved one", async () => {
    const { deliverableId, channelIds } = await deliverableWithChannels([
      "youtube",
      "instagram",
    ]);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: channelIds[1],
    });

    expect(result.data).toMatchObject({ channelId: channelIds[1] });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      channelId: channelIds[1],
    });
  });

  it("re-resolves the channel on an edit and keeps the publication date", async () => {
    const { deliverableId, channelIds } = await deliverableWithChannels([
      "youtube",
      "instagram",
    ]);
    await alreadyPublished(deliverableId, channelIds[0]);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://www.instagram.com/p/abc",
    });

    expect(result).toEqual({
      data: {
        deliverableId,
        publishedUrl: "https://www.instagram.com/p/abc",
        publishedAt: ORIGINALLY_PUBLISHED_AT,
        channelId: channelIds[1],
      },
    });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      publishedUrl: "https://www.instagram.com/p/abc",
      publishedAt: ORIGINALLY_PUBLISHED_AT,
      channelId: channelIds[1],
    });
  });

  it("asks for a channel on an edit when the new url matches none", async () => {
    const { deliverableId, channelIds } = await deliverableWithChannels([
      "youtube",
    ]);
    await alreadyPublished(deliverableId, channelIds[0]);
    const before = await allDeliverables();

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://www.instagram.com/p/abc",
    });

    expect(result).toEqual({ serverError: "Pick a channel for this post" });
    expect(await allDeliverables()).toEqual(before);
  });

  it("saves a picked channel on an edit and keeps the publication date", async () => {
    const { deliverableId, channelIds } = await deliverableWithChannels([
      "youtube",
      "substack",
      "substack",
    ]);
    await alreadyPublished(deliverableId, channelIds[0]);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://example.substack.com/p/hello",
      channelId: channelIds[2],
    });

    expect(result.data).toMatchObject({
      channelId: channelIds[2],
      publishedAt: ORIGINALLY_PUBLISHED_AT,
    });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      publishedUrl: "https://example.substack.com/p/hello",
      publishedAt: ORIGINALLY_PUBLISHED_AT,
      channelId: channelIds[2],
    });
  });

  it("refuses a channel that belongs to another creator", async () => {
    const { deliverableId } = await deliverableWithChannels(["youtube"]);
    const other = await seedCreator();
    const foreign = await prisma.channel.findFirstOrThrow({
      where: { creatorId: other.creatorId },
      select: { id: true },
    });
    const before = await allDeliverables();

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId,
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: foreign.id,
    });

    expect(result).toEqual({
      serverError: "That channel does not belong to this creator.",
    });
    expect(await allDeliverables()).toEqual(before);
  });

  it.each(["not-a-url", "javascript:alert(document.cookie)"])(
    "rejects %s as a post url",
    async (publishedUrl) => {
      const { deliverableId, channelIds } = await deliverableWithChannels([
        "youtube",
      ]);
      const before = await allDeliverables();

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId,
        publishedUrl,
        channelId: channelIds[0],
      });

      expect(result).toHaveProperty("validationErrors");
      expect(await allDeliverables()).toEqual(before);
    },
  );
});
