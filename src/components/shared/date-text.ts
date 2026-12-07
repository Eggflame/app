import { format } from "date-fns";

export function toDateValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function monthNames(locale: string, month: "short" | "long"): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { month });
  return Array.from({ length: 12 }, (_, index) =>
    formatter
      .format(new Date(2026, index, 1))
      .toLowerCase()
      .replace(/\.$/, ""),
  );
}

function monthIndex(word: string, locale: string): number {
  for (const each of [locale, "en-US"]) {
    const short = monthNames(each, "short").indexOf(word);
    if (short !== -1) return short;
    if (word.length < 3) continue;
    const long = monthNames(each, "long").findIndex((name) =>
      name.startsWith(word),
    );
    if (long !== -1) return long;
  }
  return -1;
}

function dayComesFirst(locale: string): boolean {
  const parts = new Intl.DateTimeFormat(locale).formatToParts(new Date());
  return (
    parts.findIndex((part) => part.type === "day") <
    parts.findIndex((part) => part.type === "month")
  );
}

function calendarDay(year: number, month: number, day: number): string | null {
  const date = new Date(year, month, day);
  return date.getFullYear() === year &&
    date.getMonth() === month &&
    date.getDate() === day
    ? toDateValue(date)
    : null;
}

/**
 * Reads a typed date: `yyyy-MM-dd`, a day with a month name and a four-digit
 * year in any order, or day, month and year as numbers in the locale's order.
 * Returns the `yyyy-MM-dd` value, `""` for empty text, or `null` when the text
 * is not a date.
 */
export function parseTypedDate(text: string, locale: string): string | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === "") return "";

  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso)
    return calendarDay(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

  const numeric = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (numeric) {
    const [first, second] = [Number(numeric[1]), Number(numeric[2])];
    const [day, month] = dayComesFirst(locale)
      ? [first, second]
      : [second, first];
    return calendarDay(Number(numeric[3]), month - 1, day);
  }

  const tokens = trimmed.split(/[\s,.]+/).filter(Boolean);
  const words = tokens.filter((token) => !/^\d+$/.test(token));
  const years = tokens.filter((token) => /^\d{4}$/.test(token));
  const days = tokens.filter((token) => /^\d{1,2}$/.test(token));
  if (
    tokens.length !== 3 ||
    words.length !== 1 ||
    years.length !== 1 ||
    days.length !== 1
  ) {
    return null;
  }
  const month = monthIndex(words[0], locale);
  if (month === -1) return null;
  return calendarDay(Number(years[0]), month, Number(days[0]));
}
