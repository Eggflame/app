import { globSync, statSync } from "node:fs";
import { moduleOf, type Report } from "./mutation-report";

export interface Shard {
  module: string;
  slug: string;
  files: string[];
  complete: boolean;
}

export const dirGlobs = (path: string): string[] => {
  const dir = path.replace(/\/+$/, "");
  return [
    `${dir}/**/*.ts`,
    `!${dir}/**/*.test.ts`,
    `!${dir}/**/components/**`,
    `!${dir}/**/__mocks__/**`,
  ];
};

export const pathGlobs = (path: string): string[] => {
  const found = statSync(path, { throwIfNoEntry: false });
  if (!found) throw new Error(`No such path: ${path}`);
  return found.isDirectory() ? dirGlobs(path) : [path];
};

export const expand = (globs: string[]): string[] => {
  const matches = (patterns: string[]) =>
    patterns.length ? new Set(globSync(patterns)) : new Set<string>();
  const included = matches(globs.filter((glob) => !glob.startsWith("!")));
  const excluded = matches(
    globs.filter((glob) => glob.startsWith("!")).map((glob) => glob.slice(1)),
  );
  return [...included].filter((file) => !excluded.has(file)).sort();
};

export const slugOf = (module: string) => module.replaceAll("/", "-");

const group = (files: string[]) => Map.groupBy(files, moduleOf);

export const shards = (
  selected: string[],
  everything: (module: string) => string[],
): Shard[] =>
  [...group(selected)].map(([module, files]) => ({
    module,
    slug: slugOf(module),
    files,
    complete:
      files.length > 0 &&
      everything(module).every((file) => files.includes(file)),
  }));

export const merge = (reports: Report[]): Report => {
  const files: Report["files"] = {};
  for (const report of reports) {
    for (const [file, entry] of Object.entries(report.files)) {
      if (files[file]) {
        throw new Error(`${file} is in more than one report`);
      }
      files[file] = entry;
    }
  }
  return { files };
};
