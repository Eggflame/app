import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NameInput } from "@/components/shared/name-input";

const render = (length: number) =>
  renderToStaticMarkup(<NameInput value={"a".repeat(length)} readOnly />);

describe("NameInput", () => {
  it("stops at the name limit", () => {
    expect(render(0)).toContain('maxLength="120"');
  });

  it("shows a counter only near the limit", () => {
    expect(render(99)).not.toContain("/120");
    expect(render(100)).toContain("100/120");
    expect(render(120)).toContain("120/120");
  });
});
