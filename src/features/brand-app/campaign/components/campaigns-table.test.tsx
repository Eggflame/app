import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CampaignsTable } from "./campaigns-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("CampaignsTable", () => {
  it("keeps campaign and status on a narrow screen and hides the rest", () => {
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

    expect(html).toContain("table-fixed");
    expect(html).toContain("lg:min-w-[640px]");
    expect(html).not.toMatch(/\bclass="[^"]*(?<!:)min-w-\[640px\]/);

    const heads = [...html.matchAll(/<th\b[^>]*>.*?<\/th>/g)].map((m) => m[0]);
    expect(heads.map((head) => head.replace(/<[^>]+>/g, ""))).toEqual([
      "Campaign",
      "Status",
      "Creators",
      "Target go-live",
    ]);
    expect(heads[0]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[1]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[2]).toContain("lg:table-cell");
    expect(heads[3]).toContain("lg:table-cell");

    expect(html).toContain('title="Vectorbase 2.0 launch"');
    expect(html).toContain("5 of 6 posts published");
    expect(html).toContain("Nov 2, 2026");
    expect(html).toMatch(/active/i);
  });

  it("uses the singular for one post", () => {
    const html = renderToString(
      <CampaignsTable
        locale="en-US"
        rows={[
          {
            id: "cmp_3",
            name: "One post",
            status: "active",
            targetDateIso: null,
            creators: [],
            postsPublished: { published: 1, total: 1 },
          },
        ]}
      />,
    );
    expect(html).toContain("1 of 1 post published");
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
