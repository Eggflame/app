import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CampaignsTable } from "./campaigns-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("CampaignsTable", () => {
  it("hides secondary columns below md so campaign and status fit on a phone", () => {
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

    expect(html).toContain("md:min-w-[640px]");
    expect(html).not.toMatch(/\bclass="[^"]*(?<!:)min-w-\[640px\]/);

    const heads = [...html.matchAll(/<th\b[^>]*>.*?<\/th>/g)].map((m) => m[0]);
    expect(heads).toHaveLength(4);
    expect(heads[0]).not.toContain("md:table-cell");
    expect(heads[0]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[1]).toContain("hidden");
    expect(heads[1]).toContain("md:table-cell");
    expect(heads[2]).toContain("hidden");
    expect(heads[2]).toContain("md:table-cell");
    expect(heads[3]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);

    expect(html).toContain("Vectorbase 2.0 launch");
    expect(html).toContain("Nov 2, 2026");
    expect(html).toContain("active");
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
