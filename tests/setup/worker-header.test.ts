import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SCANNED = [
  "tests/e2e",
  "tests/api",
  "tests/helpers",
  "tests/fixtures.ts",
];

const CALLS = [
  { call: /\bfetch\(/g, needs: /\bWORKER_HEADERS\b/, fix: "WORKER_HEADERS" },
  {
    call: /\.newContext\(|\bbrowser\.newPage\(/g,
    needs: /\bCONTEXT_OPTIONS\b/,
    fix: "CONTEXT_OPTIONS",
  },
];

const argumentsAt = (source: string, open: number) => {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "(") depth += 1;
    if (source[index] === ")") depth -= 1;
    if (depth === 0) return source.slice(open, index + 1);
  }
  return source.slice(open);
};

/**
 * The sandbox's proxy sends a request without the worker header to the
 * sandbox's own app, whose database no spec seeds.
 */
const headerless = (file: string, source: string) =>
  CALLS.flatMap(({ call, needs, fix }) =>
    [...source.matchAll(call)].flatMap((match) => {
      const open = match.index + match[0].length - 1;
      if (needs.test(argumentsAt(source, open))) return [];
      const line = source.slice(0, match.index).split("\n").length;
      return [
        `${file}:${line} calls ${match[0]}) without ${fix} from tests/setup/sandbox.ts. Pass it, so the proxy routes the request to this worker's app and not to the sandbox's own.`,
      ];
    }),
  );

describe("the e2e worker header", () => {
  it("flags a call without the header", () => {
    for (const source of [
      "await fetch(BASE_URL + '/api', { method: 'POST' });",
      "const context = await browser.newContext();",
      "const context = await browser.newContext({ baseURL: BASE_URL });",
      "const page = await browser.newPage();",
      "const api = await request.newContext({ baseURL });",
    ]) {
      expect(headerless("a.ts", source)).toHaveLength(1);
    }
  });

  it("passes a call that sends it", () => {
    for (const source of [
      "await fetch(url, { headers: { ...WORKER_HEADERS, a: f(1) } });",
      "const context = await browser.newContext(CONTEXT_OPTIONS);",
      "await browser.newContext({ ...CONTEXT_OPTIONS, locale: g('x') });",
      "const page = await browser.newPage(CONTEXT_OPTIONS);",
      "const page = await context.newPage();",
    ]) {
      expect(headerless("a.ts", source)).toEqual([]);
    }
  });

  it("is sent by every request a spec makes to the app", () => {
    const files = execFileSync("git", ["ls-files", "--", ...SCANNED], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter((file) => /\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(20);

    const offenders = files.flatMap((file) =>
      headerless(file, readFileSync(path.join(ROOT, file), "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
