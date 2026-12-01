import { type Db, MongoServerError, ObjectId } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLinkLookup,
  TRACKED_LINK_COLLECTION,
  TRACKED_LINK_DAILY_CLICKS_COLLECTION,
} from "./links.ts";

const SLUG = "bcdfghjk";
const DESTINATION = "https://brand.test/launch";
const LINK_ID = new ObjectId();
const NOW = new Date("2026-11-03T12:34:56.789Z");
const TODAY = new Date("2026-11-03T00:00:00.000Z");

const findOneAndUpdate = vi.fn();
const updateOne = vi.fn();
const collection = vi.fn((name: string) =>
  name === TRACKED_LINK_DAILY_CLICKS_COLLECTION
    ? { updateOne }
    : { findOneAndUpdate },
);
const db = { collection } as unknown as Db;

const lookup = createLinkLookup(db);

const upsertWith = (filteredClickCount: number) => [
  { trackedLinkId: LINK_ID, day: TODAY },
  { $inc: { clickCount: 1, filteredClickCount } },
  { upsert: true },
];

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockResolvedValue({
    _id: LINK_ID,
    destinationUrl: DESTINATION,
  });
  updateOne.mockReset();
  updateOne.mockResolvedValue({ acknowledged: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createLinkLookup", () => {
  it("reads the tracked link and daily clicks collections", () => {
    collection.mockClear();
    createLinkLookup(db);

    expect(collection).toHaveBeenCalledWith(TRACKED_LINK_COLLECTION);
    expect(TRACKED_LINK_COLLECTION).toBe("tracked_link");
    expect(collection).toHaveBeenCalledWith(
      TRACKED_LINK_DAILY_CLICKS_COLLECTION,
    );
    expect(TRACKED_LINK_DAILY_CLICKS_COLLECTION).toBe(
      "tracked_link_daily_clicks",
    );
  });

  it("increments both counters for an unflagged fetch in one operation", async () => {
    await expect(lookup(SLUG, false)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG },
      { $inc: { clickCount: 1, filteredClickCount: 1 } },
      { projection: { _id: 1, destinationUrl: 1 } },
    );
  });

  it("increments clickCount only for a flagged fetch", async () => {
    await expect(lookup(SLUG, true)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG },
      { $inc: { clickCount: 1 } },
      { projection: { _id: 1, destinationUrl: 1 } },
    );
  });

  it("matches on the slug alone, so a leftover expiry date never blocks a redirect", async () => {
    await lookup(SLUG, false);

    expect(findOneAndUpdate.mock.calls[0]?.[0]).toEqual({ slug: SLUG });
  });

  it("upserts the UTC day of an unflagged click with both counters", async () => {
    await lookup(SLUG, false);

    expect(updateOne).toHaveBeenCalledExactlyOnceWith(...upsertWith(1));
  });

  it("upserts the UTC day of a flagged click with clickCount only", async () => {
    await lookup(SLUG, true);

    expect(updateOne).toHaveBeenCalledExactlyOnceWith(...upsertWith(0));
  });

  it("reports an unknown slug as a miss without a second write", async () => {
    findOneAndUpdate.mockResolvedValue(null);

    await expect(lookup("nosuchsl", true)).resolves.toEqual({
      outcome: "miss",
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("retries the upsert once when two first clicks of a day race", async () => {
    updateOne.mockRejectedValueOnce(
      new MongoServerError({ message: "E11000 duplicate key", code: 11000 }),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(lookup(SLUG, false)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });
    expect(updateOne).toHaveBeenCalledTimes(2);
    expect(updateOne).toHaveBeenNthCalledWith(2, ...upsertWith(1));
    expect(error).not.toHaveBeenCalled();
  });

  it("still redirects when the day write fails and logs one line without request data", async () => {
    updateOne.mockRejectedValue(new Error("write conflict"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(lookup(SLUG, false)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });
    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledExactlyOnceWith(
      `[redirect] ${SLUG} daily clicks write failed: write conflict`,
    );
  });

  it("propagates a failed update as a failed lookup without retrying", async () => {
    findOneAndUpdate.mockRejectedValue(new Error("database unreachable"));

    await expect(lookup(SLUG, false)).rejects.toThrow("database unreachable");
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(updateOne).not.toHaveBeenCalled();
  });
});
