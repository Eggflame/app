import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function sourceFiles(pattern: RegExp) {
  const src = join(process.cwd(), "src");
  return readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter(
      (file) =>
        pattern.test(file) &&
        !/\.test\.tsx?$|(^|\/)__mocks__\/|^test\//.test(file),
    )
    .sort()
    .map((file) => ({ file, source: readFileSync(join(src, file), "utf8") }));
}
