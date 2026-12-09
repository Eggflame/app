import { describe, expect, it } from "vitest";
import config from "../../playwright.config";

describe("playwright config", () => {
  it("fails the run when a test passes only on its retry", () => {
    expect(config.retries).toBeGreaterThan(0);
    expect(config.failOnFlakyTests).toBe(true);
  });

  it("records a trace only on the retry of a failed test", () => {
    expect(config.use?.trace).toBe("on-first-retry");
  });
});
