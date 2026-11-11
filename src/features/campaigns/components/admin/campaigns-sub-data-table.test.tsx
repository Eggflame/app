import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CampaignRow } from "./campaigns-sub-columns";
import { CampaignsSubDataTable } from "./campaigns-sub-data-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const campaigns: CampaignRow[] = [
  {
    id: "current",
    name: "Current Campaign",
    status: "completed",
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
    archived: false,
  },
  {
    id: "archived",
    name: "Archived Campaign",
    status: "completed",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    archived: true,
  },
];

function renderTable() {
  return renderToString(
    <NuqsTestingAdapter>
      <CampaignsSubDataTable campaigns={campaigns} relatedLabel="Creator" />
    </NuqsTestingAdapter>,
  );
}

describe("campaign sub-table rows", () => {
  it("hides archived campaigns when no status is selected", () => {
    const html = renderTable();
    expect(html).toContain("Current Campaign");
    expect(html).not.toContain("Archived Campaign");
  });
});
