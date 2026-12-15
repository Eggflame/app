import { describe, expect, it } from "vitest";
import { deployFailed } from "./deploy-check";

const quiet = [
  { name: "release-check / run", conclusion: "success" },
  { name: "release-approve", conclusion: "skipped" },
  { name: "release-tasks", conclusion: "skipped" },
  { name: "release-ready", conclusion: "success" },
  { name: "app-deploy / deploy", conclusion: "success" },
  { name: "redirect-deploy / deploy", conclusion: "success" },
  { name: "smoke", conclusion: "success" },
];
const replace = (name: string, conclusion: string) =>
  quiet.map((job) => (job.name === name ? { name, conclusion } : job));

describe("deployFailed", () => {
  it("passes a quiet release that skipped its approval and tasks", () => {
    expect(deployFailed(quiet)).toBe(false);
  });

  it("fails a release that deployed nothing, though no job failed", () => {
    const skipped = quiet
      .filter((job) => !job.name.includes("deploy") && job.name !== "smoke")
      .concat(
        { name: "app-deploy", conclusion: "skipped" },
        { name: "redirect-deploy", conclusion: "skipped" },
        { name: "smoke", conclusion: "skipped" },
      );
    expect(deployFailed(skipped)).toBe(true);
  });

  it("fails when one deploy or the smoke check did not pass", () => {
    expect(deployFailed(replace("redirect-deploy / deploy", "skipped"))).toBe(
      true,
    );
    expect(deployFailed(replace("smoke", "failure"))).toBe(true);
  });

  it("fails when any job failed or was cancelled", () => {
    expect(deployFailed(replace("release-tasks", "failure"))).toBe(true);
    expect(deployFailed(replace("release-check / run", "cancelled"))).toBe(
      true,
    );
  });
});
