import { posix } from "node:path";

export function pagesWithoutLoading(
  files: { file: string; source: string }[],
): string[] {
  const names = new Set(files.map(({ file }) => file));
  return files
    .filter(
      ({ file, source }) =>
        posix.basename(file) === "page.tsx" &&
        !(/\bredirect\(/.test(source) && !/\/>|<\//.test(source)) &&
        !names.has(posix.join(posix.dirname(file), "loading.tsx")),
    )
    .map(({ file }) => posix.dirname(file));
}
