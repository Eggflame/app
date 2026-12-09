import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const PNPM_COMMANDS = [
  "add",
  "audit",
  "dlx",
  "exec",
  "install",
  "outdated",
  "remove",
  "tsx",
  "update",
];

function collectDocFiles(): string[] {
  const roots = ["AGENTS.md", "CLAUDE.md", "README.md"];
  const docDirs = ["docs", "docs/domain", "docs/engineering"];
  const files = roots.map((rel) => path.join(ROOT, rel));
  const skillsDir = path.join(ROOT, ".agents/skills");

  for (const entry of readdirSync(skillsDir, { recursive: true })) {
    if (String(entry).endsWith(".md")) {
      files.push(path.join(skillsDir, String(entry)));
    }
  }

  for (const dir of docDirs) {
    const absDir = path.join(ROOT, dir);
    for (const entry of readdirSync(absDir)) {
      if (entry.endsWith(".md")) {
        files.push(path.join(absDir, entry));
      }
    }
  }
  return files;
}

function headingSlugs(markdown: string): Set<string> {
  const slugs = new Set<string>();
  for (const line of markdown.split("\n")) {
    const match = /^#{1,6}\s+(.+)$/.exec(line.trim());
    if (!match) continue;
    const slug = match[1]
      .toLowerCase()
      .replace(/[`*_~()[\]{}:.,/\\'"!?]/g, "")
      .trim()
      .replace(/\s+/g, "-");
    slugs.add(slug);
  }
  return slugs;
}

describe("repository documentation integrity", () => {
  const docFiles = collectDocFiles();

  it("resolves every relative Markdown link and heading anchor", () => {
    const brokenLinks: string[] = [];

    for (const file of docFiles) {
      const relFile = path.relative(ROOT, file);
      const content = readFileSync(file, "utf8");
      const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;

      for (const match of content.matchAll(linkRegex)) {
        const rawTarget = match[1].trim();
        if (
          rawTarget.startsWith("http://") ||
          rawTarget.startsWith("https://") ||
          rawTarget.startsWith("mailto:")
        ) {
          continue;
        }

        const [filePart, anchorPart] = rawTarget.split("#");
        const targetPath = filePart
          ? path.resolve(path.dirname(file), filePart)
          : file;

        if (!existsSync(targetPath)) {
          brokenLinks.push(`${relFile} -> ${rawTarget} (missing file)`);
          continue;
        }

        if (anchorPart && targetPath.endsWith(".md")) {
          const targetSlugs = headingSlugs(readFileSync(targetPath, "utf8"));
          if (!targetSlugs.has(anchorPart.toLowerCase())) {
            brokenLinks.push(
              `${relFile} -> ${rawTarget} (missing heading #${anchorPart})`,
            );
          }
        }
      }
    }

    expect(brokenLinks).toEqual([]);
  });

  it("resolves every cited repo path in backticks", () => {
    const brokenPaths: string[] = [];
    const codePathRegex =
      /`((?:src|tests|services|scripts|prisma|lint|\.agents|\.github|docs|generated)\/[A-Za-z0-9_./-]+)`/g;

    for (const file of docFiles) {
      const relFile = path.relative(ROOT, file);
      const content = readFileSync(file, "utf8");

      for (const match of content.matchAll(codePathRegex)) {
        const cited = match[1].replace(/[.,;:]+$/, "");
        if (!existsSync(path.join(ROOT, cited))) {
          brokenPaths.push(
            `${relFile}: ${cited} does not exist. Cite the current path or delete the line.`,
          );
        }
      }
    }

    expect(brokenPaths).toEqual([]);
  });

  it("keeps the housekeeping skill free of repo paths and commands, so it works when copied to another repo", () => {
    const skill = readFileSync(
      path.join(ROOT, ".agents/skills/housekeeping/SKILL.md"),
      "utf8",
    );
    const repoOnly = [
      ...skill.matchAll(/`[^`\n]*(?:\/|pnpm )[^`\n]*`|`[a-z-]+` skill/g),
    ].map(
      (match) =>
        `housekeeping/SKILL.md: ${match[0]} only exists in this repo. Ask the question without it: AGENTS.md and the repo's own skills supply repo facts.`,
    );

    expect(repoOnly).toEqual([]);
  });

  it("names only pnpm scripts that exist", () => {
    const scripts = ["package.json", "services/redirect/package.json"].flatMap(
      (rel) =>
        Object.keys(
          JSON.parse(readFileSync(path.join(ROOT, rel), "utf8")).scripts,
        ),
    );
    const known = new Set([...scripts, ...PNPM_COMMANDS]);
    const unknown = docFiles.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/`pnpm ([a-z][\w:-]*)/g)]
        .filter((match) => !known.has(match[1]))
        .map(
          (match) =>
            `${path.relative(ROOT, file)}: \`pnpm ${match[1]}\` is no script. Name a script from package.json or delete the line.`,
        ),
    );

    expect(unknown).toEqual([]);
  });
});
