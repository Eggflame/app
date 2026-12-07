import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatePicker, toDateValue } from "./date-picker";

function render(props: Partial<Parameters<typeof DatePicker>[0]>) {
  return renderToString(
    <DatePicker id="deadline" value="" onChange={() => {}} {...props} />,
  );
}

describe("DatePicker", () => {
  it("shows the date in the app's date format", () => {
    expect(render({ value: "2026-12-17" })).toContain("Dec 17, 2026");
  });

  it("shows the placeholder when there is no date", () => {
    expect(render({})).toContain("Pick a date");
    expect(render({ placeholder: "No deadline" })).toContain("No deadline");
  });

  it("shows the placeholder for a value that is not a date", () => {
    expect(render({ value: "nope" })).toContain("Pick a date");
  });

  it("is a labelled button that announces its date, not a native date input", () => {
    const html = render({ value: "2026-12-17" });
    expect(html).toContain('<button type="button" id="deadline"');
    expect(html).toContain('aria-describedby="deadline-value"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain('type="date"');
  });

  it("has a clear button only when the field is optional and holds a date", () => {
    expect(render({ value: "2026-12-17", clearable: true })).toContain(
      'aria-label="Clear date"',
    );
    expect(render({ value: "", clearable: true })).not.toContain("Clear date");
    expect(render({ value: "2026-12-17" })).not.toContain("Clear date");
  });

  it("marks an invalid field on the trigger", () => {
    expect(render({ "aria-invalid": true })).toContain('aria-invalid="true"');
  });
});

describe("toDateValue", () => {
  it("returns the value a native date input holds for the chosen calendar day", () => {
    expect(toDateValue(new Date(2026, 11, 17))).toBe("2026-12-17");
    expect(toDateValue(new Date(2026, 0, 1, 23, 59))).toBe("2026-01-01");
    expect(toDateValue(new Date(2027, 2, 5, 0, 0))).toBe("2027-03-05");
  });
});
