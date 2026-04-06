export function buildCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
): string {
  const csvLines = [
    headers.join(","),
    ...rows.map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(","),
    ),
  ];
  return csvLines.join("\n");
}
