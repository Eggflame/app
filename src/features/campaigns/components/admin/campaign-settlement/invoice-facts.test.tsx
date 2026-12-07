import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InvoiceFacts } from "./invoice-facts";

function terms(paymentTermsDays: number) {
  return renderToString(
    <InvoiceFacts
      referenceId={null}
      paymentTermsDays={paymentTermsDays}
      dueDate={null}
      paid={false}
      locale="en-US"
    />,
  ).replace(/<!-- -->/g, "");
}

describe("InvoiceFacts", () => {
  it("says 1 day, not 1 days", () => {
    expect(terms(1)).toContain("1 day<");
    expect(terms(1)).not.toContain("1 days");
  });

  it("says days for other terms", () => {
    expect(terms(30)).toContain("30 days");
  });
});
