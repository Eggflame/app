export interface Mutant {
  status: string;
  mutatorName: string;
  replacement?: string;
  location: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
}

export interface Report {
  files: Record<string, { source: string; mutants: Mutant[] }>;
}

export interface Score {
  score: number;
  detected: number;
  survived: number;
  noCoverage: number;
}

export interface Summary {
  modules: Record<string, Score>;
  files: Record<string, Score>;
}

export const moduleOf = (file: string) => {
  const parts = file.split("/");
  return parts.slice(0, parts[1] === "features" ? 3 : 2).join("/");
};

const score = (mutants: Mutant[]): Score => {
  const count = (...statuses: string[]) =>
    mutants.filter((mutant) => statuses.includes(mutant.status)).length;
  const detected = count("Killed", "Timeout");
  const survived = count("Survived");
  const noCoverage = count("NoCoverage");
  const valid = detected + survived + noCoverage;
  return {
    score: valid ? Math.round((detected / valid) * 10_000) / 100 : 100,
    detected,
    survived,
    noCoverage,
  };
};

export const summarize = (report: Report): Summary => {
  const files = Object.entries(report.files).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  const modules = Map.groupBy(files, ([file]) => moduleOf(file));
  return {
    modules: Object.fromEntries(
      [...modules].map(([name, entries]) => [
        name,
        score(entries.flatMap(([, { mutants }]) => mutants)),
      ]),
    ),
    files: Object.fromEntries(
      files.map(([file, { mutants }]) => [file, score(mutants)]),
    ),
  };
};

const excerpt = (source: string, { location: { start, end } }: Mutant) => {
  const lines = source.split("\n").slice(start.line - 1, end.line);
  lines[lines.length - 1] = lines[lines.length - 1].slice(0, end.column - 1);
  lines[0] = lines[0].slice(start.column - 1);
  return lines.join("\n");
};

const oneLine = (code: string) => {
  const flat = code.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 77)}...` : flat;
};

export const survivors = (report: Report): string[] =>
  Object.entries(report.files)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([file, { source, mutants }]) =>
      mutants
        .filter(({ status }) => ["Survived", "NoCoverage"].includes(status))
        .sort(
          (a, b) =>
            a.location.start.line - b.location.start.line ||
            a.location.start.column - b.location.start.column,
        )
        .map(
          (mutant) =>
            `${mutant.status} ${file}:${mutant.location.start.line}:${mutant.location.start.column} ${mutant.mutatorName}: ${oneLine(excerpt(source, mutant))} => ${oneLine(mutant.replacement ?? "")}`,
        ),
    );

export const table = (now: Summary, baseline?: Summary): string => {
  const rows = (title: string, key: keyof Summary) => {
    const entries = Object.entries(now[key]);
    if (entries.length === 0) return [];
    return [
      `| ${title} | Score | Baseline | Survived | No coverage |`,
      "|---|---|---|---|---|",
      ...entries.map(
        ([name, { score, survived, noCoverage }]) =>
          `| ${name} | ${score} | ${baseline?.[key][name]?.score ?? "-"} | ${survived} | ${noCoverage} |`,
      ),
      "",
    ];
  };
  return [...rows("Module", "modules"), ...rows("File", "files")].join("\n");
};
