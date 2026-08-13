import { describe, expect, it } from "vitest";
import { isGuardedLinkClick } from "@/hooks/use-dirty-guard";

const CURRENT = "https://app.example.com/admin/brands/b1?tab=overview";

function anchor(href: string, target: string | null = null) {
  return { href, target };
}

describe("isGuardedLinkClick", () => {
  it("guards in-app navigation to another page", () => {
    expect(
      isGuardedLinkClick(
        anchor("https://app.example.com/admin/payouts"),
        CURRENT,
      ),
    ).toBe(true);
  });

  it("guards navigation that only changes the query string", () => {
    expect(
      isGuardedLinkClick(
        anchor("https://app.example.com/admin/brands/b1?tab=danger"),
        CURRENT,
      ),
    ).toBe(true);
  });

  it("ignores links to the exact current page", () => {
    expect(isGuardedLinkClick(anchor(CURRENT), CURRENT)).toBe(false);
  });

  it("ignores hash-only navigation on the current page", () => {
    expect(
      isGuardedLinkClick(
        anchor("https://app.example.com/admin/brands/b1?tab=overview#section"),
        CURRENT,
      ),
    ).toBe(false);
  });

  it("ignores cross-origin links, which beforeunload already covers", () => {
    expect(
      isGuardedLinkClick(anchor("https://stripe.com/invoices/in_1"), CURRENT),
    ).toBe(false);
  });

  it("ignores links opening in a new tab", () => {
    expect(
      isGuardedLinkClick(
        anchor("https://app.example.com/admin/payouts", "_blank"),
        CURRENT,
      ),
    ).toBe(false);
  });

  it("ignores unparsable hrefs", () => {
    expect(isGuardedLinkClick(anchor("https://"), CURRENT)).toBe(false);
  });
});
