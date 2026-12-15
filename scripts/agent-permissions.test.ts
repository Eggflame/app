import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const read = (file: string) =>
  JSON.parse(readFileSync(join(ROOT, file), "utf8"));

type Rule = { why: string; claude: string[] };
type Rules = { ask?: Rule[]; deny?: Rule[] };

describe("agent permissions", () => {
  const rules: Rules = read("permissions.json");

  it("writes .claude/settings.json from permissions.json", () => {
    const wanted = Object.fromEntries(
      (["ask", "deny"] as const)
        .filter((kind) => rules[kind]?.length)
        .map((kind) => [kind, rules[kind]?.flatMap((rule) => rule.claude)]),
    );
    expect(
      read(".claude/settings.json").permissions,
      "Edit permissions.json, then run `python3 ~/.agents/bin/permissions.py --repo .`, or copy its claude patterns into .claude/settings.json in the same order.",
    ).toEqual(wanted);
  });

  it("gives every rule a reason", () => {
    for (const rule of [...(rules.ask ?? []), ...(rules.deny ?? [])]) {
      expect(rule.why).toMatch(/\.$/);
      expect(rule.claude.length).toBeGreaterThan(0);
    }
  });
});
