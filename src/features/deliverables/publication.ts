import type { ChannelPlatform } from "@/generated/prisma/enums";

export type PublicationChannel = {
  id: string;
  platform: ChannelPlatform;
  handle: string;
};

export type PublishedChannel = Pick<PublicationChannel, "platform" | "handle">;

export type DeliverablePublication = {
  url: string;
  publishedAt: Date;
  channel: PublishedChannel | null;
};

export function toDeliverablePublication(
  deliverable: {
    publishedUrl: string | null;
    publishedAt: Date | null;
    channel: PublishedChannel | null;
  } | null,
): DeliverablePublication | null {
  if (!deliverable) return null;
  const { publishedUrl, publishedAt } = deliverable;
  if (!publishedUrl || !publishedAt) return null;
  return { url: publishedUrl, publishedAt, channel: deliverable.channel };
}
