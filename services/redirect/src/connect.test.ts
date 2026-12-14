import { afterEach, describe, expect, it, vi } from "vitest";
import { connectWithRetry } from "./connect.ts";

const wait = vi.fn(async () => {});

afterEach(() => {
  vi.restoreAllMocks();
  wait.mockClear();
});

describe("connectWithRetry", () => {
  it("connects again after a failed first connect, so lookups work once the database is back", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new Error("server selection timed out"))
      .mockRejectedValueOnce(new Error("server selection timed out"))
      .mockResolvedValueOnce(undefined);

    await connectWithRetry(connect, { wait });

    expect(connect).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls).toEqual([[1000], [2000]]);
  });

  it("logs why the connect failed", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new Error("querySrv ETIMEOUT"))
      .mockResolvedValueOnce(undefined);

    await connectWithRetry(connect, { wait });

    expect(log).toHaveBeenCalledWith(
      "[redirect] database unreachable (Error: querySrv ETIMEOUT), retrying in 1000 ms",
    );
  });

  it("stops retrying once the server shuts down", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    let stopping = false;
    const connect = vi.fn(async () => {
      stopping = true;
      throw new Error("down");
    });

    await connectWithRetry(connect, { wait, stopped: () => stopping });

    expect(connect).toHaveBeenCalledTimes(1);
  });
});
