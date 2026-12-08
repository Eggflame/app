import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import * as icons from "./icons";

const SRC = path.resolve(__dirname, "..");
const MAP = path.join(SRC, "components", "icons.ts");
const PACKAGE_IMPORT =
  /(?:^(?:import|export)\b[^;]*?from\s+|\b(?:import|require)\(\s*)["']@phosphor-icons\/react[^"']*["']/m;

function filesImportingIconPackage(
  files: { file: string; source: string }[],
): string[] {
  return files
    .filter(({ file, source }) => file !== MAP && PACKAGE_IMPORT.test(source))
    .map(({ file }) => path.relative(SRC, file));
}

function sourceFiles(dir: string): { file: string; source: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return [{ file, source: readFileSync(file, "utf8") }];
  });
}

describe("icon imports", () => {
  it("flags a file that imports the icon package directly", () => {
    const file = path.join(SRC, "features", "x.tsx");
    expect(
      filesImportingIconPackage([
        { file, source: 'import { HouseIcon } from "@phosphor-icons/react";' },
        {
          file: path.join(SRC, "features", "y.tsx"),
          source: ["await import(", '"@phosphor-icons/react/ssr")'].join(""),
        },
        {
          file: path.join(SRC, "features", "z.ts"),
          source: ["require(", '"@phosphor-icons/react")'].join(""),
        },
        {
          file: MAP,
          source: 'export { HouseIcon } from "@phosphor-icons/react/ssr";',
        },
      ]),
    ).toEqual(["features/x.tsx", "features/y.tsx", "features/z.ts"]);
  });

  it("finds no file outside the icon map that imports the icon package", () => {
    expect(filesImportingIconPackage(sourceFiles(SRC))).toEqual([]);
  });
});

describe("icon map", () => {
  it("hides every icon from assistive tech", () => {
    const visible = Object.entries(icons).filter(
      ([, icon]) =>
        !renderToStaticMarkup(createElement(icon)).includes(
          'aria-hidden="true"',
        ),
    );
    expect(visible.map(([name]) => name)).toEqual([]);
  });
});
