import type { Db } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLinkLookup, TRACKED_LINK_COLLECTION } from "./links.ts";

const SLUG = "bcdfghjk";
const DESTINATION = "https://brand.test/launch";

const findOneAndUpdate = vi.fn();
const collection = vi.fn(() => ({ findOneAndUpdate }));
const db = { collection } as unknown as Db;

const lookup = createLinkLookup(db);

beforeEach(() => {
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockResolvedValue({ destinationUrl: DESTINATION });
});

describe("createLinkLookup", () => {
  it("reads the tracked link collection", () => {
    expect(collection).toHaveBeenCalledWith(TRACKED_LINK_COLLECTION);
    expect(TRACKED_LINK_COLLECTION).toBe("tracked_link");
  });

  it("increments both counters for an unflagged fetch in one operation", async () => {
    await expect(lookup(SLUG, false)).resolves.toBe(DESTINATION);

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG },
      { $inc: { clickCount: 1, filteredClickCount: 1 } },
      { projection: { destinationUrl: 1 } },
    );
  });

  it("increments clickCount only for a flagged fetch", async () => {
    await expect(lookup(SLUG, true)).resolves.toBe(DESTINATION);

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG },
      { $inc: { clickCount: 1 } },
      { projection: { destinationUrl: 1 } },
    );
  });

  it("returns null for an unknown slug without a second write", async () => {
    findOneAndUpdate.mockResolvedValue(null);

    await expect(lookup("nosuchsl", true)).resolves.toBeNull();
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it("propagates a failed update as a failed lookup without retrying", async () => {
    findOneAndUpdate.mockRejectedValue(new Error("database unreachable"));

    await expect(lookup(SLUG, false)).rejects.toThrow("database unreachable");
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });
});
