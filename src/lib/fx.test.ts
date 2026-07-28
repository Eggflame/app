import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/fx/db", () => ({
  getFxRate: vi.fn(),
  upsertFxRate: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getFxRate, upsertFxRate } from "@/features/fx/db";
import { convertCents, getRatesForBase } from "@/lib/fx";
import { logger } from "@/lib/logger";

const DAY_MS = 24 * 60 * 60 * 1000;

const fetchMock = vi.fn();

function storedRow(rates: Record<string, number>, ageMs: number) {
  return {
    id: "fx_1",
    base: "EUR",
    rates,
    fetchedAt: new Date(Date.now() - ageMs),
  };
}

function setStoredRow(row: ReturnType<typeof storedRow> | null) {
  vi.mocked(getFxRate).mockResolvedValue(row as never);
}

function respondOk(rates: Record<string, number>) {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ rates }) });
}

describe("getRatesForBase", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(upsertFxRate).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the cached rates without fetching when the row is fresh", async () => {
    setStoredRow(storedRow({ USD: 1.05 }, DAY_MS - 1000));

    const rates = await getRatesForBase("EUR");

    expect(rates).toEqual({ USD: 1.05 });
    expect(getFxRate).toHaveBeenCalledWith("EUR");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(upsertFxRate).not.toHaveBeenCalled();
  });

  it("refetches and upserts when the row is older than 24h", async () => {
    setStoredRow(storedRow({ USD: 1.0 }, DAY_MS + 1000));
    respondOk({ USD: 1.2, GBP: 0.85 });

    const rates = await getRatesForBase("EUR");

    expect(rates).toEqual({ USD: 1.2, GBP: 0.85 });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.frankfurter.dev/v1/latest?base=EUR",
    );
    expect(upsertFxRate).toHaveBeenCalledWith("EUR", {
      USD: 1.2,
      GBP: 0.85,
    });
  });

  it("treats an exactly-24h-old row as stale", async () => {
    setStoredRow(storedRow({ USD: 1.0 }, DAY_MS));
    respondOk({ USD: 1.3 });

    expect(await getRatesForBase("EUR")).toEqual({ USD: 1.3 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("fetches when no row is stored at all", async () => {
    setStoredRow(null);
    respondOk({ USD: 1.1 });

    const rates = await getRatesForBase("EUR");

    expect(rates).toEqual({ USD: 1.1 });
    expect(upsertFxRate).toHaveBeenCalledWith("EUR", { USD: 1.1 });
  });

  it("falls back to the stale row when the refresh throws", async () => {
    setStoredRow(storedRow({ USD: 0.99 }, DAY_MS * 3));
    fetchMock.mockRejectedValue(new Error("network down"));

    const rates = await getRatesForBase("EUR");

    expect(rates).toEqual({ USD: 0.99 });
    expect(upsertFxRate).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ base: "EUR" }),
      expect.stringContaining("falling back to stale rates"),
    );
  });

  it("treats a non-ok HTTP response as a failure", async () => {
    setStoredRow(storedRow({ USD: 0.98 }, DAY_MS * 2));
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({}),
    });

    const rates = await getRatesForBase("EUR");

    expect(rates).toEqual({ USD: 0.98 });
    expect(upsertFxRate).not.toHaveBeenCalled();
  });

  it("returns null when the refresh fails and nothing is stored", async () => {
    setStoredRow(null);
    fetchMock.mockRejectedValue(new Error("network down"));

    expect(await getRatesForBase("EUR")).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ base: "EUR" }),
      expect.stringContaining("no stored rates available"),
    );
  });

  it("returns null when a non-ok response arrives and nothing is stored", async () => {
    setStoredRow(null);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({}),
    });

    expect(await getRatesForBase("EUR")).toBeNull();
    expect(upsertFxRate).not.toHaveBeenCalled();
  });

  it("falls back to the stale row when the upsert fails", async () => {
    setStoredRow(storedRow({ USD: 1.0 }, DAY_MS * 2));
    respondOk({ USD: 1.4 });
    vi.mocked(upsertFxRate).mockRejectedValue(new Error("DB down"));

    expect(await getRatesForBase("EUR")).toEqual({ USD: 1.0 });
  });

  it("passes the base through verbatim without normalising case", async () => {
    setStoredRow(null);
    respondOk({ USD: 1.1 });

    await getRatesForBase("eur");

    expect(getFxRate).toHaveBeenCalledWith("eur");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.frankfurter.dev/v1/latest?base=eur",
    );
  });
});

describe("convertCents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(upsertFxRate).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("converts using the rate for the target currency", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    expect(await convertCents(100_000, "EUR", "USD")).toBe(150_000);
  });

  it("rounds to whole minor units", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    expect(await convertCents(999, "EUR", "USD")).toBe(1_499);
  });

  it("uppercases both currencies before looking up the rate", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    expect(await convertCents(100_000, "eur", "usd")).toBe(150_000);
    expect(getFxRate).toHaveBeenCalledWith("EUR");
  });

  it("returns null when the currencies match", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    expect(await convertCents(100_000, "EUR", "eur")).toBeNull();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("still hits the rate lookup for a same-currency conversion", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    await convertCents(100_000, "EUR", "EUR");

    expect(getFxRate).toHaveBeenCalledWith("EUR");
  });

  it("returns null and warns when the target currency has no rate", async () => {
    setStoredRow(storedRow({ USD: 1.5 }, 0));

    expect(await convertCents(100_000, "EUR", "JPY")).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      { from: "EUR", to: "JPY" },
      "FX rate not available for target currency",
    );
  });

  it("returns null without warning when no rates are available at all", async () => {
    setStoredRow(null);
    fetchMock.mockRejectedValue(new Error("network down"));

    expect(await convertCents(100_000, "EUR", "USD")).toBeNull();
    expect(logger.warn).not.toHaveBeenCalledWith(
      { from: "EUR", to: "USD" },
      "FX rate not available for target currency",
    );
  });
});
