import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BrandCampaignViewModel } from "../view-model";
import { CampaignDetail } from "./campaign-detail";

function campaign(
  overrides: Partial<BrandCampaignViewModel> = {},
): BrandCampaignViewModel {
  return {
    id: "cmp_1",
    name: "Vector search webinar",
    status: "completed",
    targetDateIso: "2026-09-01T00:00:00.000Z",
    todayDay: "2026-11-24",
    invoiceNotice: null,
    invoice: null,
    campaignTotal: { amountDueCents: null, currency: "EUR" },
    postsPublished: { published: 0, total: 0 },
    trackedDeliverables: [],
    untrackedDeliverables: [],
    chartDays: [],
    posts: [],
    ...overrides,
  };
}

function render(vm: BrandCampaignViewModel) {
  return renderToString(<CampaignDetail campaign={vm} locale="en-US" />);
}

describe("CampaignDetail", () => {
  it("says the campaign is not invoiced yet instead of a dash", () => {
    expect(render(campaign())).toContain("Not invoiced yet");
  });

  it("labels the campaign total as including VAT", () => {
    const html = render(
      campaign({
        campaignTotal: { amountDueCents: 640000, currency: "EUR" },
      }),
    );
    expect(html).toContain("incl. VAT");
  });

  it("links a paid invoice by number and status", () => {
    const html = render(
      campaign({
        campaignTotal: { amountDueCents: 640000, currency: "EUR" },
        invoice: {
          number: "EGG-0007",
          status: "paid",
          hostedUrl: "https://invoice.stripe.com/i/paid",
        },
      }),
    );
    expect(html).toContain("EGG-0007");
    expect(html).toContain("https://invoice.stripe.com/i/paid");
    expect(html).toContain("View invoice");
  });

  it("offers Pay invoice once, in the banner, and View invoice in the stats row", () => {
    const html = render(
      campaign({
        status: "active",
        campaignTotal: { amountDueCents: 1850000, currency: "EUR" },
        invoiceNotice: {
          status: "overdue",
          dueDateIso: "2026-11-20T00:00:00.000Z",
          amountDueCents: 1850000,
          currency: "EUR",
          hostedUrl: "https://invoice.stripe.com/i/open",
        },
        invoice: {
          number: "EGG-0042",
          status: "overdue",
          hostedUrl: "https://invoice.stripe.com/i/open",
        },
      }),
    );
    expect(html.match(/Pay invoice/g)).toHaveLength(1);
    expect(html).toContain("View invoice");
  });

  it("shows the target go-live date when set and omits it when empty", () => {
    expect(render(campaign())).toContain("Target go-live");
    expect(render(campaign())).toContain("Sep 1, 2026");
    expect(render(campaign({ targetDateIso: null }))).not.toContain(
      "Target go-live",
    );
  });

  it("wraps legend chips instead of scrolling them sideways", () => {
    const html = render(
      campaign({
        status: "active",
        trackedDeliverables: [
          {
            id: "del_1",
            creatorName: "Priya Raman",
            channel: "youtube",
            label: "Priya Raman, YouTube",
            color: "var(--chart-1)",
            totalClicks: 1284,
            isPublished: true,
            publishedDay: "2026-11-10",
          },
          {
            id: "del_2",
            creatorName: "Jonas Weber",
            channel: "substack",
            label: "Jonas Weber, Substack",
            color: "var(--chart-2)",
            totalClicks: 846,
            isPublished: true,
            publishedDay: "2026-11-13",
          },
        ],
      }),
    );

    expect(html).toContain("flex flex-wrap items-center gap-2");
    expect(html).not.toContain("-mx-4 flex items-center gap-2 overflow-x-auto");
  });
});
