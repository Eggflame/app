import type { Db } from "mongodb";

export const TRACKED_LINK_COLLECTION = "tracked_link";

type TrackedLinkDocument = {
  slug: string;
  destinationUrl: string;
};

export type LinkLookup = (slug: string) => Promise<string | null>;

export function createLinkLookup(db: Db): LinkLookup {
  const links = db.collection<TrackedLinkDocument>(TRACKED_LINK_COLLECTION);

  return async (slug) => {
    const link = await links.findOne(
      { slug },
      { projection: { destinationUrl: 1 } },
    );

    return link?.destinationUrl ?? null;
  };
}
