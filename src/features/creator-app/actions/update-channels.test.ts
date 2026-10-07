import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { updateChannelsAction } from "@/features/creator-app/actions/update-channels";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const organization = { id: "org_creator", name: "Sam Streams" };

describe("updateChannelsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActor({
      role: "user",
      user: { id: "usr_sam" },
      session: { activeOrganizationId: organization.id },
      platform: null,
    });
    resolve(db.creator.findFirst, { id: "crt_1", organization });
    resolve(db.creator.findUnique, {
      id: "crt_1",
      channels: [{ id: "chn_own" }, { id: "chn_dropped" }],
    });
    resolve(db.channel.deleteMany, { count: 1 });
    resolve(db.channel.update, {});
    resolve(db.channel.createMany, { count: 1 });
    resolve(db.channel.findMany, [
      { id: "chn_own", platform: "youtube", handle: "sam", url: null },
    ]);
  });

  it("syncs the signed-in creator's channels and returns them with ids", async () => {
    const result = await updateChannelsAction({
      channels: [
        { id: "chn_own", platform: "youtube", handle: "sam", followerCount: 5 },
        { platform: "tiktok", handle: "@sam" },
      ],
    });

    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_creator" },
      include: { channels: { select: { id: true } } },
    });
    expect(db.channel.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["chn_dropped"] } },
    });
    expect(db.channel.update).toHaveBeenCalledWith({
      where: { id: "chn_own" },
      data: expect.objectContaining({ handle: "sam", followerCount: 5 }),
    });
    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          creatorId: "crt_1",
          platform: "tiktok",
          url: "https://tiktok.com/@sam",
        }),
      ],
    });
    expect(result).toEqual({
      data: {
        channels: [
          {
            id: "chn_own",
            platform: "youtube",
            handle: "sam",
            url: "",
            followerCount: undefined,
          },
        ],
      },
    });
  });

  it("never updates a channel owned by another creator", async () => {
    await updateChannelsAction({
      channels: [
        { id: "chn_own", platform: "youtube", handle: "sam" },
        { id: "chn_foreign", platform: "youtube", handle: "hijack" },
      ],
    });

    expect(db.channel.update).toHaveBeenCalledTimes(1);
    expect(db.channel.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "chn_own" } }),
    );
  });

  it("requires at least one channel", async () => {
    const result = await updateChannelsAction({ channels: [] });

    expect(result).toHaveProperty("validationErrors");
    expect(db.channel.deleteMany).not.toHaveBeenCalled();
  });
});
