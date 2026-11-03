import type { Db, ObjectId } from "mongodb";

export const TRACKED_LINK_COLLECTION = "tracked_link";
export const TRACKED_LINK_CLICK_COLLECTION = "tracked_link_click";

type TrackedLinkDocument = {
  slug: string;
  destinationUrl: string;
  clickCount: number;
  filteredClickCount: number;
};

type TrackedLinkClickDocument = {
  trackedLinkId: ObjectId;
  clickedAt: Date;
  flagged: boolean;
};

export type LookupResult =
  | { outcome: "hit"; destinationUrl: string }
  | { outcome: "miss" };

export type LinkLookup = (
  slug: string,
  flagged: boolean,
) => Promise<LookupResult>;

export function createLinkLookup(db: Db): LinkLookup {
  const links = db.collection<TrackedLinkDocument>(TRACKED_LINK_COLLECTION);
  const clicks = db.collection<TrackedLinkClickDocument>(
    TRACKED_LINK_CLICK_COLLECTION,
  );

  return async (slug, flagged) => {
    const link = await links.findOneAndUpdate(
      { slug },
      {
        $inc: flagged
          ? { clickCount: 1 }
          : { clickCount: 1, filteredClickCount: 1 },
      },
      { projection: { _id: 1, destinationUrl: 1 } },
    );

    if (!link) return { outcome: "miss" };

    try {
      await clicks.insertOne({
        trackedLinkId: link._id,
        clickedAt: new Date(),
        flagged,
      });
    } catch (error) {
      console.error(
        `[redirect] ${slug} click write failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }

    return { outcome: "hit", destinationUrl: link.destinationUrl };
  };
}
