import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestError, register } from "@/instrumentation";
import { logger } from "@/lib/logger";

vi.mock("@/lib/logger");

const request = { path: "/brands", method: "POST", headers: { cookie: "s" } };
const context = {
  routerKind: "App Router",
  routePath: "/api/brands/route",
  routeType: "route",
  revalidateReason: undefined,
} as const;

describe("instrumentation", () => {
  const original = { error: console.error, warn: console.warn };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    console.error = original.error;
    console.warn = original.warn;
  });

  it("logs a request error through the logger in the Node.js runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const error = new Error("route failed");

    await onRequestError(error, request, context);

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        err: error,
        path: "/brands",
        method: "POST",
        routePath: "/api/brands/route",
        routeType: "route",
      }),
      "route failed",
    );
  });

  it("does nothing in the edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");

    await onRequestError(new Error("edge"), request, context);

    expect(logger.error).not.toHaveBeenCalled();
  });

  it("routes console output through the logger in production", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NODE_ENV", "production");

    await register();
    console.warn("slow render");

    expect(logger.warn).toHaveBeenCalledWith("slow render");
  });
});
