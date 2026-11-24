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
            startDateIso: "2026-11-02T00:00:00.000Z",
            endDateIso: "2026-12-13T00:00:00.000Z",
            dayProgress: { currentDay: 23, totalDays: 42 },
            creators: ["Priya Raman"],
            postsPublished: { published: 5, total: 6 },
          },
        ]}
      />,
    );
    expect(html).toMatch(/data-slot="table-container"[^>]*overflow-x-auto/);
    const firstCell = html.match(/<td[^>]*>/)?.[0] ?? "";
    expect(firstCell).toMatch(/\bsticky\b/);
  });
});
