import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/lib/logger";
import {
  flushPendingConsoleErrors,
  logRequestError,
  routeConsoleToLogger,
} from "@/lib/server-error-log";

vi.mock("@/lib/logger");

const request = {
  path: "/campaigns/abc?token=secret",
  method: "GET",
  headers: { cookie: "session=secret", authorization: "Bearer secret" },
};
const context = {
  routerKind: "App Router",
  routePath: "/campaigns/[id]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

const nextTick = () => new Promise((done) => setImmediate(done));

describe("logRequestError", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logs one error entry with the error, request and route", async () => {
    const error = Object.assign(new Error("boom"), { digest: "123" });

    await logRequestError(error, request, context);

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      {
        err: error,
        digest: "123",
        path: "/campaigns/abc",
        method: "GET",
        routePath: "/campaigns/[id]",
        routeType: "render",
        renderSource: "react-server-components",
      },
      "boom",
    );
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(
      "secret",
    );
  });

  it("wraps a thrown value that is not an Error", async () => {
    await logRequestError("plain string", request, context);

    const [fields, message] = vi.mocked(logger.error).mock.calls[0];
    expect(message).toBe("plain string");
    expect(fields).toMatchObject({ err: expect.any(Error), digest: undefined });
  });
});

describe("routeConsoleToLogger", () => {
  const original = { error: console.error, warn: console.warn };

  beforeEach(() => {
    vi.clearAllMocks();
    routeConsoleToLogger();
  });

  afterEach(() => {
    console.error = original.error;
    console.warn = original.warn;
  });

  it("logs console text as one entry", () => {
    console.warn("cache miss for %s", "/home");
    console.error("Invariant:", { page: "/home" });

    expect(logger.warn).toHaveBeenCalledWith("cache miss for /home");
    expect(logger.error).toHaveBeenCalledWith("Invariant: { page: '/home' }");
  });

  it("logs a console error with its Error under err", async () => {
    const error = new Error("unhandled");

    console.error("⨯", error);
    await nextTick();

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      { err: error },
      "⨯ unhandled",
    );
  });

  it("skips an error that onRequestError already logged", async () => {
    const error = new Error("boom");

    console.error("⨯", error);
    await logRequestError(error, request, context);
    await nextTick();

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ routePath: "/campaigns/[id]" }),
      "boom",
    );
  });

  it("logs a console warning with an Error right away", () => {
    const error = new Error("deprecated");

    console.warn(error);

    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { err: error },
      "deprecated",
    );
  });

  it("flushes a deferred console error once when the process exits", async () => {
    const error = new Error("fatal");

    console.error(error);
    flushPendingConsoleErrors();
    await nextTick();

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      { err: error },
      "fatal",
    );
    expect(process.listeners("exit")).toContain(flushPendingConsoleErrors);
  });

  it("does not loop when the logger writes to the console", () => {
    vi.mocked(logger.error).mockImplementation(() => console.error("again"));

    console.error("first");

    expect(logger.error).toHaveBeenCalledExactlyOnceWith("first");
  });

  describe("when the logger fails or re-enters", () => {
    const fallback = { error: vi.fn(), warn: vi.fn() };

    beforeEach(() => {
      console.error = fallback.error;
      console.warn = fallback.warn;
      fallback.error.mockClear();
      routeConsoleToLogger();
    });

    it("does not loop when the logger writes an Error to the console", async () => {
      const inner = new Error("again");
      vi.mocked(logger.error).mockImplementation(() => console.error(inner));

      console.error(new Error("first"));
      await nextTick();
      await nextTick();

      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(fallback.error).toHaveBeenCalledExactlyOnceWith(inner);
    });

    it("falls back to the original console when the logger throws", async () => {
      vi.mocked(logger.error).mockImplementation(() => {
        throw new Error("stdout closed");
      });
      const error = new Error("boom");

      console.error(error);
      await nextTick();

      expect(fallback.error).toHaveBeenCalledExactlyOnceWith(error);
    });
  });
});
