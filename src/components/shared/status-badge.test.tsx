import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./status-badge";

describe("StatusBadge", () => {
  it("renders the status in sentence case", () => {
    const html = renderToString(<StatusBadge status="in_progress" />);
    expect(html).toContain("In progress");
    expect(html).not.toContain("In Progress");
    expect(html).not.toContain("capitalize");
  });

  it("keeps sentence case for upper case and multi-word statuses", () => {
    expect(renderToString(<StatusBadge status="ACTIVE" />)).toContain("Active");
    expect(renderToString(<StatusBadge status="awaiting_payment" />)).toContain(
      "Awaiting payment",
    );
  });

  it("renders an outlined pill with a half icon for an in-flight status", () => {
    const html = renderToString(<StatusBadge status="active" />);
    expect(html).toContain('data-variant="running"');
    expect(html).toContain('data-status-icon="half"');
    expect(html).toContain("bg-transparent");
    expect(html).toContain("Active");
  });

  it("always pairs the word with an icon, so colour is never the only cue", () => {
    for (const status of ["draft", "active", "paid", "cancelled", "overdue"]) {
      const html = renderToString(<StatusBadge status={status} />);
      expect(html, status).toContain("<svg");
      expect(html, status).toContain('aria-hidden="true"');
    }
  });

  it("renders the pill at the kitchen sink size", () => {
    const html = renderToString(<StatusBadge status="paid" />);
    expect(html).toContain("h-[22px]");
    expect(html).toContain("px-[9px]");
    expect(html).toContain("rounded-full");
    expect(html).toContain("font-semibold");
    expect(html).toContain("size-3");
  });
});
