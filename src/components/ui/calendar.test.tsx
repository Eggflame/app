import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Calendar } from "./calendar";

describe("Calendar", () => {
  it("starts the week on Monday", () => {
    const html = renderToString(
      <Calendar mode="single" month={new Date(2026, 11, 1)} />,
    );
    const weekdays = [...html.matchAll(/aria-label="(\w+day)"/g)].map(
      ([, day]) => day,
    );

    expect(weekdays[0]).toBe("Monday");
  });
});
