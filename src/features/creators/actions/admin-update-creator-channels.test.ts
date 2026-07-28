import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: {
    creator: { findUnique: vi.fn() },
    channel: { deleteMany: vi.fn(), update: vi.fn(), createMany: vi.fn() },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminUpdateCreatorChannelsAction } from "@/features/creators/actions/admin-update-creator-channels";
import { db } from "@/lib/prisma";

function setCreator(channelIds: string[]) {
  vi.mocked(db.creator.findUnique).mockResolvedValue({
    id: "crt_1",
    channels: channelIds.map((id) => ({ id })),
  } as never);
}

describe("adminUpdateCreatorChannelsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setCreator([]);
    vi.mocked(db.channel.deleteMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(db.channel.update).mockResolvedValue({} as never);
    vi.mocked(db.channel.createMany).mockResolvedValue({ count: 0 } as never);
  });

  it("rejects an unknown creator", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue(null);

    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [],
    });

    expect(result).toEqual({ serverError: "Creator not found" });
    expect(db.channel.deleteMany).not.toHaveBeenCalled();
    expect(db.channel.createMany).not.toHaveBeenCalled();
  });

  it("looks the creator up by organization id", async () => {
    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [],
    });

    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
      include: { channels: { select: { id: true } } },
    });
  });

  it("creates channels submitted without an id", async () => {
    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        { platform: "instagram", handle: "novafilms", followerCount: 900 },
      ],
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [
        {
          creatorId: "crt_1",
          platform: "instagram",
          handle: "novafilms",
          url: "https://instagram.com/novafilms",
          followerCount: 900,
        },
      ],
    });
    expect(db.channel.update).not.toHaveBeenCalled();
    expect(db.channel.deleteMany).not.toHaveBeenCalled();
  });

  it("updates channels submitted with an id", async () => {
    setCreator(["chn_1"]);

    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        {
          id: "chn_1",
          platform: "tiktok",
          handle: "@nova",
          followerCount: 50,
        },
      ],
    });

    expect(db.channel.update).toHaveBeenCalledWith({
      where: { id: "chn_1" },
      data: {
        platform: "tiktok",
        handle: "@nova",
        url: "https://tiktok.com/@nova",
        followerCount: 50,
      },
    });
    expect(db.channel.deleteMany).not.toHaveBeenCalled();
    expect(db.channel.createMany).not.toHaveBeenCalled();
  });

  it("deletes stored channels that were dropped from the submission", async () => {
    setCreator(["chn_1", "chn_2", "chn_3"]);

    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [{ id: "chn_2", platform: "youtube", handle: "nova" }],
    });

    expect(db.channel.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["chn_1", "chn_3"] } },
    });
  });

  it("deletes before updating and creating", async () => {
    setCreator(["chn_1", "chn_2"]);

    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        { id: "chn_2", platform: "youtube", handle: "nova" },
        { platform: "twitter", handle: "nova" },
      ],
    });

    const deleteOrder = vi.mocked(db.channel.deleteMany).mock
      .invocationCallOrder[0];
    const updateOrder = vi.mocked(db.channel.update).mock
      .invocationCallOrder[0];
    const createOrder = vi.mocked(db.channel.createMany).mock
      .invocationCallOrder[0];
    expect(deleteOrder).toBeLessThan(updateOrder);
    expect(updateOrder).toBeLessThan(createOrder);
  });

  it("wipes every channel when an empty list is submitted", async () => {
    setCreator(["chn_1", "chn_2"]);

    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [],
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.channel.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["chn_1", "chn_2"] } },
    });
    expect(db.channel.createMany).not.toHaveBeenCalled();
  });

  it("derives the url from platform and handle, ignoring a submitted url", async () => {
    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        {
          platform: "youtube",
          handle: "nova",
          url: "https://example.com/wrong",
        },
      ],
    });

    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ url: "https://youtube.com/@nova" })],
    });
  });

  it("keeps the submitted url only for the other platform", async () => {
    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        {
          platform: "other",
          handle: "nova",
          url: "https://nova.example.com",
        },
      ],
    });

    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ url: "https://nova.example.com" })],
    });
  });

  it("nulls the url for the other platform with a blank submitted url", async () => {
    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [{ platform: "other", handle: "nova", url: "" }],
    });

    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ url: null })],
    });
  });

  it("nulls a missing follower count", async () => {
    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [{ platform: "linkedin", handle: "nova" }],
    });

    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ followerCount: null })],
    });
  });

  it("handles a mixed create, update and delete submission", async () => {
    setCreator(["chn_keep", "chn_drop"]);

    await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [
        { id: "chn_keep", platform: "substack", handle: "nova" },
        { platform: "twitter", handle: "@nova" },
      ],
    });

    expect(db.channel.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["chn_drop"] } },
    });
    expect(db.channel.update).toHaveBeenCalledWith({
      where: { id: "chn_keep" },
      data: expect.objectContaining({ url: "https://nova.substack.com" }),
    });
    expect(db.channel.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ url: "https://x.com/nova" })],
    });
  });

  it("rejects a blank handle", async () => {
    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [{ platform: "youtube", handle: "" }],
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown platform", async () => {
    const result = await adminUpdateCreatorChannelsAction({
      organizationId: "org_1",
      channels: [{ platform: "myspace" as never, handle: "nova" }],
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });
});
