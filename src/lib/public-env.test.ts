import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const ALLOWED = ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_APP_URL"];
const PUBLIC_NAME = /NEXT_PUBLIC_[A-Z0-9_]+/g;

function unlisted(file: string, source: string): string[] {
  return (source.match(PUBLIC_NAME) ?? [])
    .filter((name) => !ALLOWED.includes(name))
    .map(
      (name) =>
        `${file} names ${name}. Next.js ships it to the browser. Read a secret on the server without the prefix, or add a value that is safe to publish to ALLOWED.`,
    );
}

function sourceFiles(): string[] {
  return execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { encoding: "utf8" },
  )
    .split("\0")
    .filter(
      (file) =>
        file &&
        statSync(file, { throwIfNoEntry: false })?.isFile() &&
        !file.endsWith(".md") &&
        file !== "src/lib/public-env.test.ts",
    );
}

describe("public environment variables", () => {
  it("names only the allowed ones", () => {
    const files = sourceFiles();
    expect(files).toContain("src/config/app.ts");
    expect(
      files.flatMap((file) => unlisted(file, readFileSync(file, "utf8"))),
    ).toEqual([]);
  });

  it("exposes nothing through the next.config env key", () => {
    expect(
      nextConfig.env,
      "Do not set `env` in next.config.ts.",
    ).toBeUndefined();
  });

  it("fails a name that is not allowed", () => {
    expect(
      unlisted("x.ts", "process.env.NEXT_PUBLIC_STRIPE_SECRET_KEY"),
    ).toHaveLength(1);
    expect(unlisted("x.ts", "process.env.NEXT_PUBLIC_APP_URL")).toEqual([]);
  });
});
