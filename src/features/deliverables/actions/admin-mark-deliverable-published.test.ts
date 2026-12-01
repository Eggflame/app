import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminMarkDeliverablePublishedAction } from "@/features/deliverables/actions/admin-mark-deliverable-published";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-02-11T09:30:00.000Z");

function setDeliverable(
  overrides: {
    channelId?: string | null;
    creatorId?: string;
    publishedAt?: Date | null;
    campaignStatus?: string;
    campaignArchivedAt?: Date | null;
    channels?: { id: string; platform: ChannelPlatform }[];
  } = {},
) {
  resolve(db.deliverable.findUnique, {
    channelId: overrides.channelId ?? null,
    publishedAt: overrides.publishedAt ?? null,
    lineItem: {
      creatorId: overrides.creatorId ?? "crt_1",
      campaign: {
        status: overrides.campaignStatus ?? "active",
        archivedAt: overrides.campaignArchivedAt ?? null,
      },
      creator: { channels: overrides.channels ?? [] },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW });
  setDeliverable();
  resolve(db.channel.findFirst, { id: "chn_1" });
  resolve(db.deliverable.update, {
    id: "del_1",
    publishedUrl: "https://youtube.com/watch?v=1",
    publishedAt: NOW,
    channelId: "chn_1",
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("adminMarkDeliverablePublishedAction", () => {
  it("rejects a non-admin before reading anything", async () => {
    setActor({ role: "user" });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("rejects a signed-out actor", async () => {
    setActor({ signedIn: false });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("rejects a published url that is not a url", async () => {
    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "not-a-url",
      channelId: "chn_1",
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("rejects a non-http published url", async () => {
    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "javascript:alert(document.cookie)",
      channelId: "chn_1",
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("rejects an empty deliverable id at the schema boundary", async () => {
    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("rejects an unknown deliverable", async () => {
    resolve(db.deliverable.findUnique, null);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_missing",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("refuses to record publication on a draft campaign", async () => {
    setDeliverable({ campaignStatus: "draft", channelId: "chn_existing" });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
    });

    expect(result?.serverError).toBe(
      "Publication can only be recorded while the campaign is active or completed.",
    );
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("refuses to record publication on a cancelled campaign", async () => {
    setDeliverable({ campaignStatus: "cancelled", channelId: "chn_existing" });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
    });

    expect(result?.serverError).toBe(
      "Publication can only be recorded while the campaign is active or completed.",
    );
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it.each(["active", "completed"])(
    "refuses to record publication on an archived %s campaign",
    async (campaignStatus) => {
      setDeliverable({
        campaignStatus,
        campaignArchivedAt: new Date("2026-03-01T00:00:00.000Z"),
        channelId: "chn_existing",
      });

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId: "del_1",
        publishedUrl: "https://youtube.com/watch?v=1",
      });

      expect(result?.serverError).toBe(
        "This campaign is cancelled or archived. Only the internal notes can be edited.",
      );
      expect(db.deliverable.update).not.toHaveBeenCalled();
    },
  );

  it("records publication that arrives after the campaign completed", async () => {
    setDeliverable({ campaignStatus: "completed", channelId: null });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.data).toMatchObject({ channelId: "chn_1" });
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAt: NOW,
        channelId: "chn_1",
      },
    });
  });

  it("refuses a first save when no channel resolves and none was picked", async () => {
    setDeliverable({
      channels: [{ id: "chn_ig", platform: "instagram" }],
    });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
    });

    expect(result?.serverError).toBe("Pick a channel for this post");
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("auto-resolves the channel from the url on a first save", async () => {
    setDeliverable({
      channels: [
        { id: "chn_ig", platform: "instagram" },
        { id: "chn_yt", platform: "youtube" },
      ],
    });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtu.be/1",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      publishedUrl: "https://youtu.be/1",
      publishedAt: NOW,
      channelId: "chn_yt",
    });
    expect(db.channel.findFirst).not.toHaveBeenCalled();
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        publishedUrl: "https://youtu.be/1",
        publishedAt: NOW,
        channelId: "chn_yt",
      },
    });
  });

  it("prefers the picked channel over the resolved one on a first save", async () => {
    setDeliverable({
      channels: [
        { id: "chn_yt", platform: "youtube" },
        { id: "chn_1", platform: "instagram" },
      ],
    });

    await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: expect.objectContaining({ channelId: "chn_1" }),
    });
  });

  it("re-resolves the channel on an edit when exactly one matches", async () => {
    const originallyPublishedAt = new Date("2026-01-02T08:00:00.000Z");
    setDeliverable({
      channelId: "chn_yt",
      publishedAt: originallyPublishedAt,
      channels: [
        { id: "chn_yt", platform: "youtube" },
        { id: "chn_ig", platform: "instagram" },
      ],
    });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://www.instagram.com/p/abc",
    });

    expect(result?.data).toMatchObject({
      channelId: "chn_ig",
      publishedAt: originallyPublishedAt,
    });
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        publishedUrl: "https://www.instagram.com/p/abc",
        publishedAt: originallyPublishedAt,
        channelId: "chn_ig",
      },
    });
  });

  it.each([
    ["no channel matches", [{ id: "chn_ig", platform: "instagram" }]],
    [
      "several channels match",
      [
        { id: "chn_yt_a", platform: "youtube" },
        { id: "chn_yt_b", platform: "youtube" },
      ],
    ],
  ] as const)(
    "requires a picked channel on an edit when %s",
    async (_, channels) => {
      setDeliverable({
        channelId: "chn_existing",
        publishedAt: new Date("2026-01-02T08:00:00.000Z"),
        channels: [...channels],
      });

      const result = await adminMarkDeliverablePublishedAction({
        deliverableId: "del_1",
        publishedUrl: "https://youtube.com/watch?v=2",
      });

      expect(result?.serverError).toBe("Pick a channel for this post");
      expect(db.deliverable.update).not.toHaveBeenCalled();
    },
  );

  it("saves a picked channel on an edit and keeps the publication date", async () => {
    const originallyPublishedAt = new Date("2026-01-02T08:00:00.000Z");
    setDeliverable({
      channelId: "chn_existing",
      publishedAt: originallyPublishedAt,
      channels: [
        { id: "chn_existing", platform: "youtube" },
        { id: "chn_1", platform: "substack" },
        { id: "chn_2", platform: "substack" },
      ],
    });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://example.substack.com/p/hello",
      channelId: "chn_1",
    });

    expect(result?.data).toMatchObject({
      channelId: "chn_1",
      publishedAt: originallyPublishedAt,
    });
    expect(db.channel.findFirst).toHaveBeenCalledWith({
      where: { id: "chn_1", creatorId: "crt_1" },
      select: { id: true },
    });
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        publishedUrl: "https://example.substack.com/p/hello",
        publishedAt: originallyPublishedAt,
        channelId: "chn_1",
      },
    });
  });

  it("refuses a foreign picked channel on an edit", async () => {
    setDeliverable({
      channelId: "chn_existing",
      publishedAt: new Date("2026-01-02T08:00:00.000Z"),
    });
    resolve(db.channel.findFirst, null);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://example.substack.com/p/hello",
      channelId: "chn_foreign",
    });

    expect(result?.serverError).toBe(
      "That channel does not belong to this creator.",
    );
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("refuses a channel that belongs to another creator", async () => {
    setDeliverable({ channelId: null, creatorId: "crt_1" });
    resolve(db.channel.findFirst, null);

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_foreign",
    });

    expect(result?.serverError).toBe(
      "That channel does not belong to this creator.",
    );
    expect(db.channel.findFirst).toHaveBeenCalledWith({
      where: { id: "chn_foreign", creatorId: "crt_1" },
      select: { id: true },
    });
    expect(db.deliverable.update).not.toHaveBeenCalled();
  });

  it("writes url, timestamp and channel without touching the sign-off status", async () => {
    setDeliverable({ channelId: null, creatorId: "crt_9" });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      channelId: "chn_1",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=1",
      publishedAt: NOW,
      channelId: "chn_1",
    });
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAt: NOW,
        channelId: "chn_1",
      },
    });
    const [call] = vi.mocked(db.deliverable.update).mock.calls;
    expect(call?.[0]?.data).not.toHaveProperty("status");
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("keeps the original publication date when a url is corrected later", async () => {
    const originallyPublishedAt = new Date("2026-01-02T08:00:00.000Z");
    setDeliverable({
      channelId: "chn_existing",
      publishedAt: originallyPublishedAt,
      channels: [{ id: "chn_existing", platform: "youtube" }],
    });

    const result = await adminMarkDeliverablePublishedAction({
      deliverableId: "del_1",
      publishedUrl: "https://youtube.com/watch?v=2",
    });

    expect(result?.data).toMatchObject({
      publishedUrl: "https://youtube.com/watch?v=2",
      publishedAt: originallyPublishedAt,
    });
    expect(db.deliverable.update).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: expect.objectContaining({ publishedAt: originallyPublishedAt }),
    });
  });
});
