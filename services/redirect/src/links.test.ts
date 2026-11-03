import { type Db, ObjectId } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLinkLookup,
  TRACKED_LINK_CLICK_COLLECTION,
  TRACKED_LINK_COLLECTION,
} from "./links.ts";

const SLUG = "bcdfghjk";
const DESTINATION = "https://brand.test/launch";
const LINK_ID = new ObjectId();
const NOW = new Date("2026-11-03T12:00:00.000Z");

const findOneAndUpdate = vi.fn();
const insertOne = vi.fn();
const collection = vi.fn((name: string) =>
  name === TRACKED_LINK_CLICK_COLLECTION ? { insertOne } : { findOneAndUpdate },
);
const db = { collection } as unknown as Db;

const lookup = createLinkLookup(db);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockResolvedValue({
    _id: LINK_ID,
    destinationUrl: DESTINATION,
  });
  insertOne.mockReset();
  insertOne.mockResolvedValue({ acknowledged: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createLinkLookup", () => {
  it("reads the tracked link and click collections", () => {
    expect(collection).toHaveBeenCalledWith(TRACKED_LINK_COLLECTION);
    expect(TRACKED_LINK_COLLECTION).toBe("tracked_link");
    expect(collection).toHaveBeenCalledWith(TRACKED_LINK_CLICK_COLLECTION);
    expect(TRACKED_LINK_CLICK_COLLECTION).toBe("tracked_link_click");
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

  it("records an unflagged click with the link id and the server time", async () => {
    await lookup(SLUG, false);

    expect(insertOne).toHaveBeenCalledExactlyOnceWith({
      trackedLinkId: LINK_ID,
      clickedAt: NOW,
      flagged: false,
    });
  });

  it("records a flagged click with the bot flag set", async () => {
    await lookup(SLUG, true);

    expect(insertOne).toHaveBeenCalledExactlyOnceWith({
      trackedLinkId: LINK_ID,
      clickedAt: NOW,
      flagged: true,
    });
  });

  it("reports an unknown slug as a miss without a second write", async () => {
    findOneAndUpdate.mockResolvedValue(null);

    await expect(lookup("nosuchsl", true)).resolves.toEqual({
      outcome: "miss",
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(insertOne).not.toHaveBeenCalled();
  });

  it("still redirects when the click write fails and logs one line without request data", async () => {
    insertOne.mockRejectedValue(new Error("write conflict"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(lookup(SLUG, false)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });
    expect(error).toHaveBeenCalledExactlyOnceWith(
      `[redirect] ${SLUG} click write failed: write conflict`,
    );
  });

  it("propagates a failed update as a failed lookup without retrying", async () => {
    findOneAndUpdate.mockRejectedValue(new Error("database unreachable"));

    await expect(lookup(SLUG, false)).rejects.toThrow("database unreachable");
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(insertOne).not.toHaveBeenCalled();
  });
});
