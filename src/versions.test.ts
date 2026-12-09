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
