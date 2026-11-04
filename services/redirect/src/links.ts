import { type Db, MongoServerError, type ObjectId } from "mongodb";

export const TRACKED_LINK_COLLECTION = "tracked_link";
export const TRACKED_LINK_DAILY_CLICKS_COLLECTION = "tracked_link_daily_clicks";

const DUPLICATE_KEY = 11000;

type TrackedLinkDocument = {
  slug: string;
  destinationUrl: string;
  clickCount: number;
  filteredClickCount: number;
};

type TrackedLinkDailyClicksDocument = {
  trackedLinkId: ObjectId;
  day: Date;
  clickCount: number;
  filteredClickCount: number;
};

export type LookupResult =
  | { outcome: "hit"; destinationUrl: string }
  | { outcome: "miss" };

export type LinkLookup = (
  slug: string,
  flagged: boolean,
) => Promise<LookupResult>;

const isDuplicateKey = (error: unknown) =>
  error instanceof MongoServerError && error.code === DUPLICATE_KEY;

export function createLinkLookup(db: Db): LinkLookup {
  const links = db.collection<TrackedLinkDocument>(TRACKED_LINK_COLLECTION);
  const dailyClicks = db.collection<TrackedLinkDailyClicksDocument>(
    TRACKED_LINK_DAILY_CLICKS_COLLECTION,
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

    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const countDay = () =>
      dailyClicks.updateOne(
        { trackedLinkId: link._id, day },
        { $inc: { clickCount: 1, filteredClickCount: flagged ? 0 : 1 } },
        { upsert: true },
      );

    try {
      await countDay().catch((error: unknown) => {
        if (!isDuplicateKey(error)) throw error;
        return countDay();
      });
    } catch (error) {
      console.error(
        `[redirect] ${slug} daily clicks write failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }

    return { outcome: "hit", destinationUrl: link.destinationUrl };
  };
}
