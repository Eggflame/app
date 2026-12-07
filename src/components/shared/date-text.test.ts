import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";
import { parseTypedDate, toDateValue } from "./date-text";

describe("parseTypedDate", () => {
  it.each([
    ["2026-12-07", "en-US"],
    ["7 Dec 2026", "en-US"],
    ["Dec 7, 2026", "en-US"],
    ["december 7 2026", "en-US"],
    ["  7 Dec 2026 ", "en-US"],
    ["12/7/2026", "en-US"],
    ["7/12/2026", "en-GB"],
    ["7.12.2026", "de-DE"],
    ["7. Dez. 2026", "de-DE"],
    ["7 Dec 2026", "de-DE"],
  ])("reads %s in %s as 7 December 2026", (text, locale) => {
    expect(parseTypedDate(text, locale)).toBe("2026-12-07");
  });

  it.each(["en-US", "en-GB", "de-DE", "fr-FR", "nl-NL", "tr-TR"])(
    "reads back the text the field shows in %s",
    (locale) => {
      for (const value of ["2026-01-01", "2026-05-31", "2026-09-09"]) {
        const shown = formatDate(new Date(`${value}T00:00:00`), { locale });
        expect(parseTypedDate(shown, locale)).toBe(value);
      }
    },
  );

  it.each([
    "nope",
    "31 Feb 2026",
    "2026-02-31",
    "13/13/2026",
    "7 Dec",
    "7 Dec 26",
    "Dec 2026",
    "7 Dec 2026 extra",
    "0 Dec 2026",
  ])("rejects %s", (text) => {
    expect(parseTypedDate(text, "en-US")).toBeNull();
  });

  it("reads empty text as no date", () => {
    expect(parseTypedDate("", "en-US")).toBe("");
    expect(parseTypedDate("   ", "en-US")).toBe("");
  });
});

describe("toDateValue", () => {
  it("returns the value a native date input holds for the chosen calendar day", () => {
    expect(toDateValue(new Date(2026, 11, 17))).toBe("2026-12-17");
    expect(toDateValue(new Date(2026, 0, 1, 23, 59))).toBe("2026-01-01");
    expect(toDateValue(new Date(2027, 2, 5, 0, 0))).toBe("2027-03-05");
  });
});
