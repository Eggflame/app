import type { Db } from "mongodb";

export const TRACKED_LINK_COLLECTION = "tracked_link";

type TrackedLinkDocument = {
  slug: string;
  destinationUrl: string;
  expiresAt: Date | null;
  clickCount: number;
  filteredClickCount: number;
};

export type LookupResult =
  | { outcome: "hit"; destinationUrl: string }
  | { outcome: "expired" }
  | { outcome: "miss" };

export type LinkLookup = (
  slug: string,
  flagged: boolean,
) => Promise<LookupResult>;

export function createLinkLookup(db: Db): LinkLookup {
  const links = db.collection<TrackedLinkDocument>(TRACKED_LINK_COLLECTION);

  return async (slug, flagged) => {
    const link = await links.findOneAndUpdate(
      {
        slug,
        $or: [{ expiresAt: null }, { expiresAt: { $gte: new Date() } }],
      },
      {
        $inc: flagged
          ? { clickCount: 1 }
          : { clickCount: 1, filteredClickCount: 1 },
      },
      { projection: { destinationUrl: 1 } },
    );

    if (link) return { outcome: "hit", destinationUrl: link.destinationUrl };

    const expired = await links.findOne({ slug }, { projection: { _id: 1 } });
    return expired ? { outcome: "expired" } : { outcome: "miss" };
  };
}
