import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/serving-revision.sh",
);

const serving = (traffic: object[]) =>
  execFileSync("bash", [SCRIPT], {
    input: JSON.stringify({ status: { traffic } }),
    encoding: "utf8",
  })
    .trim()
    .split("\n");

it("reads the latest revision as serving and not pinned", () => {
  expect(
    serving([{ revisionName: "rev-2", percent: 100, latestRevision: true }]),
  ).toEqual(["revision=rev-2", "pinned=false"]);
});

it("reads a rollback as pinned to the old revision", () => {
  expect(
    serving([
      { revisionName: "rev-1", percent: 100 },
      { revisionName: "rev-2", tag: "candidate" },
    ]),
  ).toEqual(["revision=rev-1", "pinned=true"]);
});

it("ignores tags that carry no traffic", () => {
  expect(
    serving([
      { revisionName: "rev-3", tag: "preview", latestRevision: true },
      { revisionName: "rev-2", percent: 100, latestRevision: true },
    ]),
  ).toEqual(["revision=rev-2", "pinned=false"]);
});
