import type { Db } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLinkLookup, TRACKED_LINK_COLLECTION } from "./links.ts";

const SLUG = "bcdfghjk";
const DESTINATION = "https://brand.test/launch";
const NOW = new Date("2026-08-11T12:00:00Z");

const findOneAndUpdate = vi.fn();
const findOne = vi.fn();
const collection = vi.fn(() => ({ findOneAndUpdate, findOne }));
const db = { collection } as unknown as Db;

const lookup = createLinkLookup(db);

const notExpired = {
  $or: [{ expiresAt: null }, { expiresAt: { $gte: NOW } }],
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockResolvedValue({ destinationUrl: DESTINATION });
  findOne.mockReset();
  findOne.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createLinkLookup", () => {
  it("reads the tracked link collection", () => {
    expect(collection).toHaveBeenCalledWith(TRACKED_LINK_COLLECTION);
    expect(TRACKED_LINK_COLLECTION).toBe("tracked_link");
  });

  it("increments both counters for an unflagged fetch in one operation", async () => {
    await expect(lookup(SLUG, false)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG, ...notExpired },
      { $inc: { clickCount: 1, filteredClickCount: 1 } },
      { projection: { destinationUrl: 1 } },
    );
    expect(findOne).not.toHaveBeenCalled();
  });

  it("increments clickCount only for a flagged fetch", async () => {
    await expect(lookup(SLUG, true)).resolves.toEqual({
      outcome: "hit",
      destinationUrl: DESTINATION,
    });

    expect(findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG, ...notExpired },
      { $inc: { clickCount: 1 } },
      { projection: { destinationUrl: 1 } },
    );
  });

  it("only matches links whose expiry is unset or at or after the fetch moment", async () => {
    await lookup(SLUG, false);

    const filter = findOneAndUpdate.mock.calls[0]?.[0];
    expect(filter.$or).toEqual([
      { expiresAt: null },
      { expiresAt: { $gte: NOW } },
    ]);
  });

  it("reports an existing link outside the expiry window as expired without incrementing", async () => {
    findOneAndUpdate.mockResolvedValue(null);
    findOne.mockResolvedValue({ _id: "someid" });

    await expect(lookup(SLUG, false)).resolves.toEqual({ outcome: "expired" });

    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(findOne).toHaveBeenCalledExactlyOnceWith(
      { slug: SLUG },
      { projection: { _id: 1 } },
    );
  });

  it("reports an unknown slug as a miss without a second write", async () => {
    findOneAndUpdate.mockResolvedValue(null);

    await expect(lookup("nosuchsl", true)).resolves.toEqual({
      outcome: "miss",
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it("propagates a failed update as a failed lookup without retrying", async () => {
    findOneAndUpdate.mockRejectedValue(new Error("database unreachable"));

    await expect(lookup(SLUG, false)).rejects.toThrow("database unreachable");
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });
});
