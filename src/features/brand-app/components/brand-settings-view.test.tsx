import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { BrandSettingsView } from "./brand-settings-view";

function render() {
  return renderToString(
    <BrandSettingsView
      brandName="Vectorbase"
      userName="Maya Hoffmann"
      billingEmail="billing@vectorbase.dev"
      billingAddress={{
        line1: "Torstrasse 140",
        line2: "Floor 3",
        city: "Berlin",
        state: "BE",
        postalCode: "10119",
        country: "DE",
      }}
      taxId="DE314159265"
      taxIdType="eu_vat"
      paymentTerms={30}
      currency="EUR"
      locale="en-US"
      apiKeys={[]}
      members={[
        {
          id: "mem_1",
          userId: "usr_maya",
          name: "Maya Hoffmann",
          email: "maya@vectorbase.dev",
          initials: "MH",
          isCurrentUser: true,
          isPending: false,
          invitedAt: new Date("2026-10-01T00:00:00.000Z"),
        },
        {
          id: "mem_2",
          userId: "usr_lena",
          name: "",
          email: "lena@vectorbase.dev",
          initials: "LE",
          isCurrentUser: false,
          isPending: true,
          invitedAt: new Date("2026-11-22T00:00:00.000Z"),
        },
      ]}
    />,
  );
}

describe("BrandSettingsView", () => {
  it("marks a pending teammate as invited", () => {
    expect(render()).toMatch(/>invited<\/span>/i);
  });

  it("lets the schema report every field error, not the browser", () => {
    expect(render()).toMatch(/<form[^>]*novalidate/i);
  });

  it("links the address, Country and Tax ID type labels to their inputs", () => {
    const html = render();
    expect(html).toContain('for="billingLine2"');
    expect(html).toContain('id="billingLine2"');
    expect(html).toContain("Address line 2");
    expect(html).toContain('for="billingState"');
    expect(html).toContain('id="billingState"');
    expect(html).toContain("State or province");
    expect(html).toContain('for="billingCountry"');
    expect(html).toContain('id="billingCountry"');
    expect(html).toContain('for="taxIdType"');
    expect(html).toContain('id="taxIdType"');
  });

  it("renders the shared Account section with name and password fields", () => {
    const html = render();
    expect(html).toContain("Account");
    expect(html).toContain("Your name");
    expect(html).toContain('value="Maya Hoffmann"');
    expect(html).toContain("Current password");
    expect(html).toContain("New password");
    expect(html).toContain("Confirm new password");
  });
});
