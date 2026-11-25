import { describe, expect, it } from "vitest";
import { formatBrandPaymentTerms } from "./settings";

describe("formatBrandPaymentTerms", () => {
  it("formats payment terms with default fallback", () => {
    expect(formatBrandPaymentTerms(30)).toBe("30 days after the invoice date");
    expect(formatBrandPaymentTerms(null)).toBe(
      "30 days after the invoice date",
    );
    expect(formatBrandPaymentTerms(1)).toBe("1 day after the invoice date");
    expect(formatBrandPaymentTerms(0)).toBe("Due on receipt");
  });
});
