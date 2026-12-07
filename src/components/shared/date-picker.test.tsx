import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatePicker } from "./date-picker";

function render(props: Partial<Parameters<typeof DatePicker>[0]>) {
  return renderToString(
    <DatePicker
      id="deadline"
      label="Deadline"
      value=""
      onChange={() => {}}
      {...props}
    />,
  );
}

function input(html: string): string {
  return html.match(/<input[^>]*>/)?.[0] ?? "";
}

describe("DatePicker", () => {
  it("shows the date in the app's date format", () => {
    expect(input(render({ value: "2026-12-17" }))).toContain(
      'value="Dec 17, 2026"',
    );
  });

  it("shows the placeholder when there is no date", () => {
    expect(input(render({}))).toContain('placeholder="Pick a date"');
    expect(input(render({}))).toContain('value=""');
    expect(input(render({ placeholder: "No deadline" }))).toContain(
      'placeholder="No deadline"',
    );
  });

  it("shows a value that is not a date as it was typed", () => {
    for (const value of ["nope", "2026-02-31", "2026"]) {
      expect(input(render({ value }))).toContain(`value="${value}"`);
    }
  });

  it("is a text input that carries the field id, not a native date input", () => {
    const field = input(render({ value: "2026-12-17" }));
    expect(field).toContain('type="text"');
    expect(field).toContain('id="deadline"');
  });

  it("has a calendar button inside the input group", () => {
    const html = render({});
    expect(html).toContain('data-slot="input-group"');
    expect(html).toMatch(
      /<button[^>]*aria-label="Open calendar"[^>]*aria-haspopup="dialog"|<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Open calendar"/,
    );
  });

  it("has a clear button only when the field is optional and holds a date", () => {
    expect(render({ value: "2026-12-17", clearable: true })).toContain(
      'aria-label="Clear date"',
    );
    expect(render({ value: "", clearable: true })).not.toContain("Clear date");
    expect(render({ value: "2026-12-17" })).not.toContain("Clear date");
  });

  it("marks an invalid field on the input", () => {
    expect(input(render({ "aria-invalid": true }))).toContain(
      'aria-invalid="true"',
    );
  });
});
