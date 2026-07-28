import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    fxRate: { findUnique: vi.fn(), upsert: vi.fn() },
  },
}));

import { db } from "@/lib/prisma";
import { getFxRate, upsertFxRate } from "./db";

const NOW = new Date("2026-07-28T12:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getFxRate", () => {
  it("looks the rate row up by base currency", async () => {
    const row = { base: "EUR", rates: { USD: 1.1 }, fetchedAt: NOW };
    vi.mocked(db.fxRate.findUnique).mockResolvedValue(row as never);

    expect(await getFxRate("EUR")).toEqual(row);
    expect(db.fxRate.findUnique).toHaveBeenCalledWith({
      where: { base: "EUR" },
    });
  });

  it("returns null when no row exists for the base", async () => {
    vi.mocked(db.fxRate.findUnique).mockResolvedValue(null as never);
    expect(await getFxRate("XXX")).toBeNull();
  });
});

describe("upsertFxRate", () => {
  it("upserts the row keyed on base with fetchedAt stamped to now", async () => {
    vi.mocked(db.fxRate.upsert).mockResolvedValue({} as never);
    const rates = { USD: 1.1, GBP: 0.85 };

    await upsertFxRate("EUR", rates);

    expect(db.fxRate.upsert).toHaveBeenCalledWith({
      where: { base: "EUR" },
      create: { base: "EUR", rates, fetchedAt: NOW },
      update: { rates, fetchedAt: NOW },
    });
  });

  it("resolves to undefined rather than returning the row", async () => {
    vi.mocked(db.fxRate.upsert).mockResolvedValue({ base: "EUR" } as never);
    expect(await upsertFxRate("EUR", {})).toBeUndefined();
  });

  it("propagates Prisma errors", async () => {
    vi.mocked(db.fxRate.upsert).mockRejectedValue(new Error("db down"));
    await expect(upsertFxRate("EUR", { USD: 1.1 })).rejects.toThrow("db down");
  });
});
