import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BUILD_ORIGIN,
  buildEnv,
  buildKey,
  type EnsureBuildOptions,
  ensureBuild,
  prune,
} from "./build-cache";

let scratch: string;
let store: string;

const write = (file: string, content: string) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const worktree = (name: string) => {
  const root = path.join(scratch, name);
  write(
    path.join(root, ".gitignore"),
    "/.next/\n/generated/\n/node_modules/\n.env*\n",
  );
  write(path.join(root, "src/page.tsx"), "page");
  write(
    path.join(root, "generated/prisma/client.ts"),
    `output: "${root}/generated/prisma"`,
  );
  write(path.join(root, "node_modules/.pnpm/lock.yaml"), "lock");
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  return root;
};

const DIST = ".next";

const fakeBuild = (root: string) =>
  vi.fn(async (env: Record<string, string>) => {
    const dist = path.join(root, DIST);
    const origin = env.NEXT_PUBLIC_APP_URL;
    write(path.join(dist, "BUILD_ID"), "id");
    write(
      path.join(dist, "server/chunk.js"),
      `engine("${root}/generated/prisma"); fetch("${origin}/api")`,
    );
    write(path.join(dist, "static/client.js"), `baseURL: "${origin}"`);
    write(path.join(dist, "server/plain.js"), "nothing to rewrite");
    write(path.join(dist, "cache/turbopack.bin"), "cache");
    write(path.join(dist, "standalone/server.js"), "standalone");
    mkdirSync(path.join(dist, "node_modules"), { recursive: true });
    symlinkSync(
      "../../node_modules/pino",
      path.join(dist, "node_modules/pino-1"),
    );
  });

const options = (root: string, origin: string): EnsureBuildOptions => ({
  root,
  distDir: DIST,
  origin,
  store,
  build: fakeBuild(root),
  log: () => {},
});

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

beforeEach(() => {
  scratch = mkdtempSync(path.join(tmpdir(), "build-cache-test-"));
  store = path.join(scratch, "store");
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("buildEnv", () => {
  it("holds no value of this worktree, so every worktree builds the same", () => {
    for (const [name, value] of Object.entries(buildEnv(DIST))) {
      expect(value, name).not.toMatch(/127\.0\.0\.1|localhost/);
    }
  });
});

describe("buildKey", () => {
  it("is the same for two worktrees with the same source", () => {
    expect(buildKey({ root: worktree("a"), distDir: DIST, env: {} })).toBe(
      buildKey({ root: worktree("b"), distDir: DIST, env: {} }),
    );
  });

  const edit = (file: string, content: string) => (root: string) => {
    write(path.join(root, file), content);
    return {};
  };

  it.each<[string, (root: string) => Partial<Parameters<typeof buildKey>[0]>]>([
    ["a source file", edit("src/page.tsx", "edited")],
    ["a new source file", edit("src/new.tsx", "new")],
    ["the dist dir", () => ({ distDir: ".sandbox/next" })],
    ["a .env file", edit(".env", "NEXT_PUBLIC_API_URL=x")],
    ["a .env.production file", edit(".env.production", "A=1")],
    [
      "an ambient NEXT_PUBLIC_ variable",
      () => ({ env: { NEXT_PUBLIC_API_URL: "x" } }),
    ],
    ["NODE_ENV", () => ({ env: { NODE_ENV: "test" } })],
    [
      "the generated Prisma client",
      edit("generated/prisma/client.ts", "regenerated"),
    ],
    ["the installed packages", edit("node_modules/.pnpm/lock.yaml", "other")],
  ])("changes with %s", (_, change) => {
    const root = worktree("a");
    const before = buildKey({ root, distDir: DIST, env: {} });
    const after = buildKey({ root, distDir: DIST, env: {}, ...change(root) });
    expect(after).not.toBe(before);
  });

  it("ignores docs and tests", () => {
    const root = worktree("a");
    const before = buildKey({ root, distDir: DIST, env: {} });
    write(path.join(root, "docs/notes.md"), "notes");
    write(path.join(root, "tests/e2e/a.spec.ts"), "spec");
    expect(buildKey({ root, distDir: DIST, env: {} })).toBe(before);
  });
});

describe("ensureBuild", () => {
  it("builds once and lets a second worktree reuse the build with its own path and origin", async () => {
    const first = worktree("first");
    const second = worktree("second");
    const firstRun = options(first, "http://127.0.0.1:20001");
    const secondRun = options(second, "http://127.0.0.1:20201");

    expect(await ensureBuild(firstRun)).toBe("built");
    expect(await ensureBuild(secondRun)).toBe("restored");

    expect(firstRun.build).toHaveBeenCalledOnce();
    expect(secondRun.build).not.toHaveBeenCalled();
    const dist = path.join(second, DIST);
    expect(readFileSync(path.join(dist, "server/chunk.js"), "utf8")).toBe(
      `engine("${second}/generated/prisma"); fetch("http://127.0.0.1:20201/api")`,
    );
    expect(readFileSync(path.join(dist, "static/client.js"), "utf8")).toBe(
      'baseURL: "http://127.0.0.1:20201"',
    );
    expect(readlinkSync(path.join(dist, "node_modules/pino-1"))).toBe(
      "../../node_modules/pino",
    );
    expect(existsSync(path.join(dist, "cache"))).toBe(false);
    expect(existsSync(path.join(dist, "standalone"))).toBe(false);
    for (const file of filesUnder(dist)) {
      expect(readFileSync(file, "utf8"), file).not.toContain(first);
      expect(readFileSync(file, "utf8"), file).not.toContain(BUILD_ORIGIN);
    }
  });

  it("gives the worktree that built its own origin, and keeps the stored copy unchanged", async () => {
    const root = worktree("a");
    await ensureBuild(options(root, "http://127.0.0.1:20001"));

    expect(
      readFileSync(path.join(root, DIST, "static/client.js"), "utf8"),
    ).toBe('baseURL: "http://127.0.0.1:20001"');
    const [entry] = readdirSync(store);
    expect(
      readFileSync(path.join(store, entry, "files/static/client.js"), "utf8"),
    ).toBe(`baseURL: "${BUILD_ORIGIN}"`);
  });

  it("skips the copy when the worktree already holds the build for its key and origin", async () => {
    const root = worktree("a");
    await ensureBuild(options(root, "http://127.0.0.1:20001"));

    expect(await ensureBuild(options(root, "http://127.0.0.1:20001"))).toBe(
      "fresh",
    );
    expect(await ensureBuild(options(root, "http://127.0.0.1:20011"))).toBe(
      "restored",
    );
  });

  it("builds again after a change to the source", async () => {
    const root = worktree("a");
    await ensureBuild(options(root, "http://127.0.0.1:20001"));
    write(path.join(root, "src/page.tsx"), "edited");

    expect(await ensureBuild(options(root, "http://127.0.0.1:20001"))).toBe(
      "built",
    );
    expect(readdirSync(store)).toHaveLength(2);
  });

  it("keeps a build with the origin in a file it cannot rewrite out of the store", async () => {
    const root = worktree("a");
    const run = options(root, "http://127.0.0.1:20001");
    const build = vi.fn(async (env: Record<string, string>) => {
      write(path.join(root, DIST, "BUILD_ID"), "id");
      write(
        path.join(root, DIST, "server/app/page.html"),
        env.NEXT_PUBLIC_APP_URL,
      );
    });

    expect(await ensureBuild({ ...run, build })).toBe("built");
    expect(build).toHaveBeenCalledTimes(2);
    expect(
      readFileSync(path.join(root, DIST, "server/app/page.html"), "utf8"),
    ).toBe("http://127.0.0.1:20001");
    expect(existsSync(store)).toBe(false);
  });

  it("builds when the stored build cannot be copied", async () => {
    const first = worktree("first");
    const second = worktree("second");
    await ensureBuild(options(first, "http://127.0.0.1:20001"));
    const [entry] = readdirSync(store);
    rmSync(path.join(store, entry, "files"), { recursive: true });
    const run = options(second, "http://127.0.0.1:20201");

    expect(await ensureBuild(run)).toBe("built");
    expect(run.build).toHaveBeenCalledOnce();
    expect(await ensureBuild(options(worktree("third"), "http://x:1"))).toBe(
      "restored",
    );
  });

  it("does not reuse a stored build with files missing, and replaces it", async () => {
    const first = worktree("first");
    const second = worktree("second");
    await ensureBuild(options(first, "http://127.0.0.1:20001"));
    const [entry] = readdirSync(store);
    rmSync(path.join(store, entry, "files/server/plain.js"));
    const run = options(second, "http://127.0.0.1:20201");

    expect(await ensureBuild(run)).toBe("built");
    expect(run.build).toHaveBeenCalledOnce();
    expect(existsSync(path.join(store, entry, "files/server/plain.js"))).toBe(
      true,
    );
  });

  it("does not store a build when the source changed while it built", async () => {
    const root = worktree("a");
    const run = options(root, "http://127.0.0.1:20001");
    const build = fakeBuild(root);
    const editDuringBuild = vi.fn(async (env: Record<string, string>) => {
      await build(env);
      write(path.join(root, "src/page.tsx"), "edited during the build");
    });

    expect(await ensureBuild({ ...run, build: editDuringBuild })).toBe("built");
    expect(existsSync(store)).toBe(false);
  });

  it("names BUILD_CACHE_MAX_MB when it is not a number", async () => {
    vi.stubEnv("BUILD_CACHE_MAX_MB", "abc");
    const { maxBytes: _, ...run } = options(worktree("a"), "http://x:1");

    await expect(ensureBuild(run)).rejects.toThrow(/BUILD_CACHE_MAX_MB/);
    vi.unstubAllEnvs();
  });
});

describe("prune", () => {
  const entry = (name: string, bytes: number, usedAt: number) => {
    const meta = path.join(store, name, "meta.json");
    write(meta, JSON.stringify({ root: "/r", rewrite: [], bytes }));
    utimesSync(meta, usedAt, usedAt);
  };

  it("removes the least recently used builds until the store fits its limit", () => {
    entry("old", 400, 1_000);
    entry("middle", 400, 2_000);
    entry("new", 400, 3_000);

    prune(store, 1_000);

    expect(readdirSync(store).sort()).toEqual(["middle", "new"]);
  });

  it("keeps the newest build even when it alone is over the limit", () => {
    entry("old", 400, 1_000);
    entry("huge", 5_000, 2_000);

    prune(store, 1_000);

    expect(readdirSync(store)).toEqual(["huge"]);
  });

  it("removes abandoned drafts, trash and entries without metadata", () => {
    entry("kept", 10, 1_000);
    write(path.join(store, ".draft-1-ab/files/x.js"), "x");
    utimesSync(path.join(store, ".draft-1-ab"), 0, 0);
    write(path.join(store, "broken/files/x.js"), "x");
    write(path.join(store, ".trash-1-ab/files/x.js"), "x");

    prune(store, 1_000);

    expect(readdirSync(store)).toEqual(["kept"]);
  });

  it("holds the store within its limit across many builds", async () => {
    const root = worktree("a");
    for (let index = 0; index < 5; index += 1) {
      write(path.join(root, "src/page.tsx"), `version ${index}`);
      await ensureBuild({
        ...options(root, "http://127.0.0.1:20001"),
        maxBytes: 600,
      });
    }
    const sizes = readdirSync(store).map(
      (name) =>
        JSON.parse(readFileSync(path.join(store, name, "meta.json"), "utf8"))
          .bytes,
    );
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThanOrEqual(
      600,
    );
  });
});
