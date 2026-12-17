import { describe, expect, it } from "vitest";
import { runFor } from "./limit";

describe("runFor", () => {
  it.each([
    [[], "integration"],
    [
      ["tests/integration/payouts/release.integration.test.ts"],
      "integration-file",
    ],
    [["tests/integration/payouts"], "integration-folder"],
    [
      [
        "tests/integration/a.integration.test.ts",
        "tests/integration/b.integration.test.ts",
      ],
      "integration-folder",
    ],
  ])("estimates an integration run of %j as %s", (args, run) => {
    expect(runFor("integration", args)).toBe(run);
  });

  it("keeps the name of every other run", () => {
    expect(runFor("e2e", ["tests/e2e/payouts.spec.ts"])).toBe("e2e");
  });
});
