import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const dependencies = (file: string): Record<string, string> => {
  const manifest = JSON.parse(read(file));
  return { ...manifest.dependencies, ...manifest.devDependencies };
};

describe("version pairs", () => {
  it("pins better-auth and @better-auth/api-key to one exact version", () => {
    const versions = dependencies("package.json");
    const fix =
      "Set better-auth and @better-auth/api-key in package.json to the same exact version, then run pnpm install.";

    expect(versions["better-auth"], fix).toMatch(/^\d+\.\d+\.\d+$/);
    expect(versions["@better-auth/api-key"], fix).toBe(versions["better-auth"]);
  });

  const major = read(".node-version").trim().split(".")[0];

  it.each(["Dockerfile", "services/redirect/Dockerfile"])(
    "builds %s on the Node major of .node-version",
    (file) => {
      expect(
        /^ARG NODE_IMAGE=node:(\d+)/m.exec(read(file))?.[1],
        `Change the Node major in .node-version, both Dockerfiles and @types/node together. ${file} differs from .node-version (${major}).`,
      ).toBe(major);
    },
  );

  it.each(["package.json", "services/redirect/package.json"])(
    "types %s for the Node major of .node-version",
    (file) => {
      expect(
        /\d+/.exec(dependencies(file)["@types/node"])?.[0],
        `Set @types/node in ${file} to the Node major of .node-version (${major}).`,
      ).toBe(major);
    },
  );
});

describe("MongoDB version", () => {
  const version = JSON.parse(read("package.json")).config?.mongodbMemoryServer
    ?.version as string;
  const fix = `Change the MongoDB version in config.mongodbMemoryServer.version of package.json (${version}), docker-compose.yml and the preview MONGO_IMAGE together.`;

  it("is pinned once, exactly, in package.json", () => {
    expect(version, fix).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("runs every mongo image in docker-compose.yml on it", () => {
    const images = [
      ...read("docker-compose.yml").matchAll(/image: mongo:(\S+)/g),
    ];
    expect(images.length, fix).toBeGreaterThan(0);
    for (const [, tag] of images) expect(tag, fix).toBe(version);
  });

  it("runs the preview database on it, pinned by digest", () => {
    expect(
      /MONGO_IMAGE: docker\.io\/library\/mongo:([^@\s]+)@sha256:[0-9a-f]{64}$/m.exec(
        read(".github/workflows/preview.yaml"),
      )?.[1],
      fix,
    ).toBe(version);
  });
});

const FETCHES_PACKAGE =
  /\b(?:npx|pnpx|bunx|pnpm dlx|yarn dlx|(?:npm (?:i|install)|pnpm add) (?:-g|--global))(?:\s+-[-\w]+)*\s+((?:\$\{\{[^}]*\}\}|[^\s$`'\"])+)/g;
const EXACT_SPEC = /^(?:@[\w.-]+\/)?[\w.-]+@(?:\d+\.\d+\.\d+|\$\{\{[^}]+\}\})$/;
const THIS_FILE = "src/versions.test.ts";

const unpinnedFetches = (source: string) =>
  [...source.matchAll(FETCHES_PACKAGE)]
    .map((match) => match[1])
    .filter((spec) => !EXACT_SPEC.test(spec));

const trackedFiles = () =>
  execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    {
      cwd: ROOT,
      encoding: "utf8",
    },
  )
    .split("\n")
    .filter(
      (file) => file && file !== THIS_FILE && !file.endsWith("pnpm-lock.yaml"),
    );

describe("release-age rule", () => {
  it("finds a package fetched without an exact version", () => {
    expect(
      unpinnedFetches(
        "pnpm dlx a@latest x\nnpx -y b@12 y\nnpx c\npnpm add -g f@next\n`npx g@1.2.3`\nnpm install -g d@1.2.3\nnpx --yes e@$" +
          "{{ steps.v.outputs.version }}",
      ),
    ).toEqual(["a@latest", "b@12", "c", "f@next"]);
  });

  it("fetches every CLI at an exact version", () => {
    const unpinned = trackedFiles().flatMap((file) => {
      let source: string;
      try {
        source = read(file);
      } catch {
        return [];
      }
      return unpinnedFetches(source).map((spec) => `${file}: ${spec}`);
    });

    expect(
      unpinned,
      "npx, pnpm dlx and npm install -g skip the lockfile, so a tag or range installs a release younger than minimumReleaseAge. Name an exact version, at least 7 days old.",
    ).toEqual([]);
  });

  it("runs the Better Auth CLI at the better-auth version", () => {
    const manifest = JSON.parse(read("package.json"));
    expect(
      manifest.scripts["auth:generate"],
      "The Better Auth CLI is the auth package. Set its version in the auth:generate script to the better-auth version.",
    ).toBe(`pnpm dlx auth@${manifest.dependencies["better-auth"]} generate`);
  });

  it.each(["pnpm-workspace.yaml", "services/redirect/pnpm-workspace.yaml"])(
    "refuses a provenance downgrade in %s",
    (file) => {
      const workspace = read(file);
      expect(workspace, `Set trustPolicy: no-downgrade in ${file}.`).toMatch(
        /^trustPolicy: no-downgrade$/m,
      );
      const excluded =
        /^trustPolicyExclude:\n((?:\s+- .+\n)*)/m.exec(workspace)?.[1] ?? "";
      for (const entry of excluded.split("\n").filter(Boolean)) {
        expect(
          entry.trim(),
          `Exclude an exact version from trustPolicy in ${file}, never a whole package.`,
        ).toMatch(/^- (?:@[\w.-]+\/)?[\w.-]+@\d+\.\d+\.\d+$/);
      }
    },
  );
});
