import { resolveChannelUrl } from "@/features/creators/channel-url";
import {
  createChannels,
  deleteChannelsByIds,
  updateChannel,
} from "@/features/creators/db";
import type { ChannelEntry } from "@/features/creators/schema";

export async function syncCreatorChannels(
  creator: { id: string; channels: { id: string }[] },
  channels: ChannelEntry[],
) {
  const ownedIds = new Set(creator.channels.map((c) => c.id));
  const submittedIds = new Set(channels.flatMap((c) => (c.id ? [c.id] : [])));
  const toDelete = [...ownedIds].filter((id) => !submittedIds.has(id));
  const toUpdate = channels.filter(
    (c): c is ChannelEntry & { id: string } =>
      c.id !== undefined && ownedIds.has(c.id),
  );
  const toCreate = channels.filter((c) => !c.id);

  const fields = (c: ChannelEntry) => ({
    platform: c.platform,
    handle: c.handle,
    url: resolveChannelUrl(c.platform, c.handle, c.url),
    followerCount: typeof c.followerCount === "number" ? c.followerCount : null,
  });

  if (toDelete.length) {
    await deleteChannelsByIds(toDelete);
  }
  await Promise.all(toUpdate.map((c) => updateChannel(c.id, fields(c))));
  if (toCreate.length) {
    await createChannels(
      toCreate.map((c) => ({ creatorId: creator.id, ...fields(c) })),
    );
  }
}
