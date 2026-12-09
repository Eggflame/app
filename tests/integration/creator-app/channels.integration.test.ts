import { describe, expect, it } from "vitest";
import { updateChannelsAction } from "@/features/creator-app/actions/update-channels";
import { seedChannel, seedCreator } from "../../helpers/seed";
import { adminJoins, channelsOf, signedInCreator } from "./scenario";

describe("updateChannelsAction", () => {
  it("updates kept channels, deletes dropped ones, creates new ones and returns the result", async () => {
    const own = await signedInCreator({
      channels: [{ platform: "youtube", handle: "sam" }],
    });
    const [kept] = await channelsOf(own.creatorId);
    const dropped = await seedChannel(own.creatorId, {
      platform: "instagram",
      handle: "sam.old",
    });
    const other = await seedCreator({
      channels: [{ platform: "youtube", handle: "kim" }],
    });
    const otherBefore = await channelsOf(other.creatorId);

    const result = await updateChannelsAction({
      channels: [
        {
          id: kept.id,
          platform: "youtube",
          handle: "samstreams",
          followerCount: 5,
        },
        { platform: "tiktok", handle: "@sam" },
      ],
    });

    const stored = await channelsOf(own.creatorId);
    expect(stored).toEqual([
      {
        id: kept.id,
        platform: "youtube",
        handle: "samstreams",
        url: "https://youtube.com/@samstreams",
        followerCount: 5,
      },
      {
        id: expect.any(String),
        platform: "tiktok",
        handle: "@sam",
        url: "https://tiktok.com/@sam",
        followerCount: null,
      },
    ]);
    expect(stored.map((channel) => channel.id)).not.toContain(
      dropped.channelId,
    );
    expect(await channelsOf(other.creatorId)).toEqual(otherBefore);
    expect(result).toEqual({
      data: {
        channels: [
          {
            id: kept.id,
            platform: "youtube",
            handle: "samstreams",
            url: "https://youtube.com/@samstreams",
            followerCount: 5,
          },
          {
            id: stored[1].id,
            platform: "tiktok",
            handle: "@sam",
            url: "https://tiktok.com/@sam",
            followerCount: undefined,
          },
        ],
      },
    });
  });

  it("never touches a channel owned by another creator", async () => {
    const own = await signedInCreator({
      channels: [{ platform: "youtube", handle: "sam" }],
    });
    const [kept] = await channelsOf(own.creatorId);
    const other = await seedCreator({
      channels: [{ platform: "youtube", handle: "kim" }],
    });
    const before = await channelsOf(other.creatorId);

    await updateChannelsAction({
      channels: [
        { id: kept.id, platform: "youtube", handle: "sam" },
        { id: before[0].id, platform: "youtube", handle: "hijack" },
      ],
    });

    expect(await channelsOf(other.creatorId)).toEqual(before);
    expect(
      (await channelsOf(own.creatorId)).map((channel) => channel.handle),
    ).toEqual(["sam"]);
  });

  it("requires at least one channel and keeps the stored ones", async () => {
    const own = await signedInCreator({
      channels: [{ platform: "youtube", handle: "sam" }],
    });
    const before = await channelsOf(own.creatorId);

    const result = await updateChannelsAction({ channels: [] });

    expect(result).toHaveProperty("validationErrors");
    expect(await channelsOf(own.creatorId)).toEqual(before);
  });

  it("rejects an admin", async () => {
    const creator = await seedCreator({
      channels: [{ platform: "youtube", handle: "sam" }],
    });
    await adminJoins(creator.organizationId);
    const before = await channelsOf(creator.creatorId);

    const result = await updateChannelsAction({
      channels: [{ platform: "tiktok", handle: "@sam" }],
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await channelsOf(creator.creatorId)).toEqual(before);
  });
});
