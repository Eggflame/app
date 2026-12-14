import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TASKS } from "@/release-tasks";

vi.mock("@/lib/prisma");

const dir = import.meta.dirname;
const TASK_FILE = /^(\d{4})-[a-z0-9-]+\.ts$/;
const taskFiles = () =>
  readdirSync(dir).filter(
    (name) => name !== "index.ts" && !name.endsWith(".test.ts"),
  );

const DESTRUCTIVE: [RegExp, string][] = [
  [/\bdrop(Collection|Database|Index|Indexes|SearchIndex)?\s*\(/, "drops"],
  [/\bdrop(Database|Indexes|SearchIndex)?["']?\s*:/, "drops by command"],
  [/\$unset|\bunset\s*:/, "unsets a field"],
  [/\$rename|renameCollection|\.rename\s*\(/, "renames"],
];

function destructiveCalls(source: string): string[] {
  return DESTRUCTIVE.filter(([pattern]) => pattern.test(source)).map(
    ([, what]) => what,
  );
}

describe("release tasks", () => {
  it("are the numbered files of src/release-tasks/, all in the registry, in order", () => {
    const files = taskFiles();
    for (const file of files) {
      expect(file, "Name a task file NNNN-what-it-does.ts").toMatch(TASK_FILE);
    }
    const ids = files.map((file) => file.replace(/\.ts$/, "")).sort();
    expect(Object.keys(TASKS)).toEqual(ids);
    expect(ids.map((id) => Number(id.slice(0, 4)))).toEqual(
      ids.map((_, i) => i + 1),
    );
  });

  it("A new task may not drop a collection or an index, or unset a field.", () => {
    const sources = [
      ...taskFiles().map((file) => join(dir, file)),
      join(dir, "..", "scripts", "index-task.ts"),
      join(dir, "..", "scripts", "release-tasks.ts"),
    ];
    for (const file of sources) {
      expect(
        destructiveCalls(readFileSync(file, "utf8")),
        `${file}: a release task only adds. Keep old data readable by the revision that still serves ("expand, then contract"), and remove nothing in a task.`,
      ).toEqual([]);
    }
  });

  it("finds each kind of destructive call", () => {
    expect(destructiveCalls('db.collection("x").dropIndex("y")')).toEqual([
      "drops",
    ]);
    expect(destructiveCalls('db.command({ drop: "payout" })')).toEqual([
      "drops by command",
    ]);
    expect(destructiveCalls("updateMany({}, { $unset: { a: 1 } })")).toEqual([
      "unsets a field",
    ]);
    expect(
      destructiveCalls("update({ data: { a: { unset: true } } })"),
    ).toEqual(["unsets a field"]);
    expect(destructiveCalls('db.collection("x").drop()')).toEqual(["drops"]);
    expect(destructiveCalls("createIndex({ a: 1 })")).toEqual([]);
  });
});
