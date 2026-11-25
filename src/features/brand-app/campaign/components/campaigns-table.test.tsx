import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CampaignsTable } from "./campaigns-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("CampaignsTable", () => {
  it("keeps the campaign column in view while the table scrolls sideways", () => {
    const html = renderToString(
      <CampaignsTable
        locale="en-US"
        rows={[
          {
            id: "cmp_1",
            name: "Vectorbase 2.0 launch",
            status: "active",
            targetDateIso: "2026-11-02T00:00:00.000Z",
            creators: ["Priya Raman"],
            postsPublished: { published: 5, total: 6 },
          },
        ]}
      />,
    );
    expect(html).toMatch(/data-slot="table-container"[^>]*overflow-x-auto/);
    const firstCell = html.match(/<td[^>]*>/)?.[0] ?? "";
    expect(firstCell).toMatch(/\bsticky\b/);
    expect(html).toContain("Nov 2, 2026");
  });

  it("renders an empty cell when targetDateIso is null", () => {
    const html = renderToString(
      <CampaignsTable
        locale="en-US"
        rows={[
          {
            id: "cmp_2",
            name: "No target date",
            status: "active",
            targetDateIso: null,
            creators: ["Priya Raman"],
            postsPublished: { published: 0, total: 1 },
          },
        ]}
      />,
    );
    expect(html).not.toContain("–");
  });
});
