import { describe, expect, it } from "vitest";
import type { BrandCampaignDetailData, BrandCampaignListItem } from "./db";
import {
  buildBrandCampaignListRows,
  buildBrandCampaignViewModel,
  computeVisibleClicksSummary,
  countPublishedPosts,
  DEFAULT_POST_SORT,
  DELIVERABLE_PALETTE,
  deliverableBrandStatus,
  deliverableColor,
  deriveCampaignInvoiceNotice,
  nextPostSort,
  revealDeliverable,
  segmentFillOpacity,
  sortBrandPosts,
  toggleHiddenDeliverable,
} from "./view-model";

const TODAY = new Date("2026-11-11T12:00:00.000Z");

describe("deliverableBrandStatus and countPublishedPosts", () => {
  it("treats a non-empty publishedUrl as published, overdue when unpublished past deadline, and in_progress otherwise", () => {
    const pastDeadline = new Date("2026-11-10T00:00:00.000Z");
    expect(
      deliverableBrandStatus({
        publishedUrl: "https://youtube.com/watch?v=1",
        deadline: null,
      }),
    ).toBe("published");
    expect(
      deliverableBrandStatus(
        {
          publishedUrl: "https://youtube.com/watch?v=1",
          deadline: new Date("2026-11-01T00:00:00.000Z"),
        },
        TODAY,
      ),
    ).toBe("published");
    expect(
      deliverableBrandStatus(
        { publishedUrl: null, deadline: pastDeadline, status: "pending" },
        TODAY,
      ),
    ).toBe("overdue");
    expect(
      deliverableBrandStatus(
        {
          publishedUrl: null,
          deadline: new Date("2026-11-11T00:00:00.000Z"),
        },
        TODAY,
      ),
    ).toBe("in_progress");
    expect(deliverableBrandStatus({ publishedUrl: null, deadline: null })).toBe(
      "in_progress",
    );
    expect(deliverableBrandStatus({ publishedUrl: "", deadline: null })).toBe(
      "in_progress",
    );
    expect(
      deliverableBrandStatus({ publishedUrl: "   ", deadline: null }),
    ).toBe("in_progress");
  });

  it("does not show an approved deliverable without a post as overdue", () => {
    expect(
      deliverableBrandStatus(
        {
          publishedUrl: null,
          deadline: new Date("2026-11-10T00:00:00.000Z"),
          status: "approved",
        },
        TODAY,
      ),
    ).toBe("in_progress");
  });

  it("counts published posts out of total deliverables", () => {
    expect(
      countPublishedPosts([
        { publishedUrl: "https://a.test" },
        { publishedUrl: null },
        { publishedUrl: "https://b.test" },
      ]),
    ).toEqual({ published: 2, total: 3 });
  });
});

describe("invoice overdue and notice", () => {
  it("returns null notice for paid or uncollectible invoices", () => {
    expect(
      deriveCampaignInvoiceNotice(
        {
          stripeInvoiceStatus: "paid",
          stripeInvoiceAmountDue: 1850000,
          stripeInvoiceDueDate: new Date("2026-11-07T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/1",
          stripeInvoiceCurrency: "eur",
          currency: "EUR",
        },
        "EUR",
        TODAY,
      ),
    ).toBeNull();
  });

  it("returns overdue notice for past-due open invoices", () => {
    expect(
      deriveCampaignInvoiceNotice(
        {
          stripeInvoiceStatus: "open",
          stripeInvoiceAmountDue: 1850000,
          stripeInvoiceDueDate: new Date("2026-11-07T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/1",
          stripeInvoiceCurrency: "eur",
          currency: "EUR",
        },
        "EUR",
        TODAY,
      ),
    ).toEqual({
      status: "overdue",
      dueDateIso: "2026-11-07T00:00:00.000Z",
      amountDueCents: 1850000,
      currency: "EUR",
      hostedUrl: "https://invoice.stripe.com/i/1",
    });
  });
});

describe("DELIVERABLE_PALETTE", () => {
  it("contains distinct categorical colors and never references brand accent or status tokens", () => {
    expect(new Set(DELIVERABLE_PALETTE).size).toBe(DELIVERABLE_PALETTE.length);
    for (const color of DELIVERABLE_PALETTE) {
      expect(color).not.toMatch(
        /--primary|--success|--warning|--destructive|--chart-1/,
      );
    }
    expect(deliverableColor(0)).toBe(DELIVERABLE_PALETTE[0]);
    expect(deliverableColor(DELIVERABLE_PALETTE.length)).toBe(
      DELIVERABLE_PALETTE[0],
    );
  });
});

describe("sortBrandPosts and nextPostSort", () => {
  const sample = [
    {
      id: "unpub_untracked",
      creatorName: "Marcus Lee",
      publishedAtIso: null,
      clicks: null,
    },
    {
      id: "sofia",
      creatorName: "Sofia Lind",
      publishedAtIso: "2026-11-08T00:00:00.000Z",
      clicks: 530,
    },
    {
      id: "priya_yt",
      creatorName: "Priya Raman",
      publishedAtIso: "2026-10-27T00:00:00.000Z",
      clicks: 1284,
    },
    {
      id: "elena_untracked",
      creatorName: "Elena Costa",
      publishedAtIso: "2026-11-05T00:00:00.000Z",
      clicks: null,
    },
    {
      id: "priya_li",
      creatorName: "Priya Raman",
      publishedAtIso: "2026-11-03T00:00:00.000Z",
      clicks: 312,
    },
    {
      id: "zero_clicks",
      creatorName: "Alex Zero",
      publishedAtIso: "2026-11-01T00:00:00.000Z",
      clicks: 0,
    },
  ];

  it("defaults to publish date ascending with missing publish dates last", () => {
    const sorted = sortBrandPosts(sample, DEFAULT_POST_SORT);
    expect(sorted.map((p) => p.id)).toEqual([
      "priya_yt",
      "zero_clicks",
      "priya_li",
      "elena_untracked",
      "sofia",
      "unpub_untracked",
    ]);
  });

  it("keeps missing publish dates last even when sorting publish date descending", () => {
    const sorted = sortBrandPosts(sample, {
      column: "publishedAt",
      direction: "desc",
    });
    expect(sorted.map((p) => p.id)).toEqual([
      "sofia",
      "elena_untracked",
      "priya_li",
      "zero_clicks",
      "priya_yt",
      "unpub_untracked",
    ]);
  });

  it("sorts clicks highest first on first click, keeps 0 clicks before untracked, and orders untracked ties by publish date", () => {
    const firstClick = nextPostSort(DEFAULT_POST_SORT, "clicks");
    expect(firstClick).toEqual({ column: "clicks", direction: "desc" });

    const desc = sortBrandPosts(sample, firstClick);
    expect(desc.map((p) => p.id)).toEqual([
      "priya_yt",
      "sofia",
      "priya_li",
      "zero_clicks",
      "elena_untracked",
      "unpub_untracked",
    ]);

    const secondClick = nextPostSort(firstClick, "clicks");
    expect(secondClick).toEqual({ column: "clicks", direction: "asc" });

    const asc = sortBrandPosts(sample, secondClick);
    expect(asc.map((p) => p.id)).toEqual([
      "zero_clicks",
      "priya_li",
      "sofia",
      "priya_yt",
      "elena_untracked",
      "unpub_untracked",
    ]);
  });

  it("sorts by creator alphabetically and breaks ties by publish date ascending", () => {
    const firstClick = nextPostSort(DEFAULT_POST_SORT, "creator");
    expect(firstClick).toEqual({ column: "creator", direction: "asc" });

    const sorted = sortBrandPosts(sample, firstClick);
    expect(sorted.map((p) => p.id)).toEqual([
      "zero_clicks",
      "elena_untracked",
      "unpub_untracked",
      "priya_yt",
      "priya_li",
      "sofia",
    ]);
  });
});

describe("buildBrandCampaignViewModel and visibility filtering", () => {
  function makeDetail(): BrandCampaignDetailData {
    return {
      campaign: {
        id: "cmp_1",
        name: "Vectorbase 2.0 launch",
        status: "active",
        currency: "EUR",
        targetDate: new Date("2026-11-15T00:00:00.000Z"),
        activatedAt: new Date("2026-11-09T08:00:00.000Z"),
        completedAt: null,
        invoices: [
          {
            id: "inv_1",
            stripeInvoiceStatus: "open",
            stripeInvoiceAmountDue: 1850000,
            stripeInvoiceDueDate: new Date("2026-11-07T00:00:00.000Z"),
            stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/test",
            stripeInvoiceCurrency: "eur",
            stripeInvoiceNumber: "EGG-0042",
            currency: "EUR",
          },
        ],
        lineItems: [
          {
            id: "li_1",
            creator: { organization: { name: "Jonas Weber" } },
            deliverable: {
              id: "del_later",
              description: "Substack deep dive",
              publishedUrl: "https://jonas.substack.com/p/1",
              publishedAt: new Date("2026-11-10T00:00:00.000Z"),
              deadline: null,
              status: "pending" as const,
              channel: { platform: "substack" },
              trackedLink: {
                id: "tl_later",
                destinationUrl: "https://vectorbase.dev/docs",
                filteredClickCount: 150,
              },
            },
          },
          {
            id: "li_2",
            creator: { organization: { name: "Marcus Lee" } },
            deliverable: {
              id: "del_unpub_tracked",
              description: "",
              publishedUrl: null,
              publishedAt: null,
              deadline: null,
              status: "pending" as const,
              channel: { platform: "youtube" },
              trackedLink: {
                id: "tl_unpub",
                destinationUrl: "https://vectorbase.dev/early",
                filteredClickCount: 20,
              },
            },
          },
          {
            id: "li_3",
            creator: { organization: { name: "Priya Raman" } },
            deliverable: {
              id: "del_earliest",
              description: "## Launch video",
              publishedUrl: "https://youtube.com/watch?v=1",
              publishedAt: new Date("2026-11-09T00:00:00.000Z"),
              deadline: null,
              status: "pending" as const,
              channel: { platform: "youtube" },
              trackedLink: {
                id: "tl_earliest",
                destinationUrl: "https://vectorbase.dev/launch",
                filteredClickCount: 300,
              },
            },
          },
          {
            id: "li_4",
            creator: { organization: { name: "Elena Costa" } },
            deliverable: {
              id: "del_untracked",
              description: "",
              publishedUrl: "https://linkedin.com/posts/1",
              publishedAt: new Date("2026-11-11T00:00:00.000Z"),
              deadline: null,
              status: "pending" as const,
              channel: { platform: "linkedin" },
              trackedLink: null,
            },
          },
        ],
      },
      dailyClicks: [
        {
          trackedLinkId: "tl_earliest",
          day: new Date("2026-11-09T00:00:00.000Z"),
          filteredClickCount: 200,
        },
        {
          trackedLinkId: "tl_earliest",
          day: new Date("2026-11-10T00:00:00.000Z"),
          filteredClickCount: 70,
        },
        {
          trackedLinkId: "tl_earliest",
          day: new Date("2026-11-11T00:00:00.000Z"),
          filteredClickCount: 30,
        },
        {
          trackedLinkId: "tl_later",
          day: new Date("2026-11-10T00:00:00.000Z"),
          filteredClickCount: 100,
        },
        {
          trackedLinkId: "tl_later",
          day: new Date("2026-11-11T00:00:00.000Z"),
          filteredClickCount: 50,
        },
        {
          trackedLinkId: "tl_unpub",
          day: new Date("2026-11-11T00:00:00.000Z"),
          filteredClickCount: 20,
        },
      ],
    };
  }

  it("orders tracked series with earliest published at bottom and unpublished tracked last, assigns stable colors, and covers activatedAt to today", () => {
    const vm = buildBrandCampaignViewModel(makeDetail(), TODAY);

    expect(vm.trackedDeliverables.map((d) => d.id)).toEqual([
      "del_earliest",
      "del_later",
      "del_unpub_tracked",
    ]);
    expect(vm.trackedDeliverables.map((d) => d.color)).toEqual([
      DELIVERABLE_PALETTE[0],
      DELIVERABLE_PALETTE[1],
      DELIVERABLE_PALETTE[2],
    ]);
    expect(vm.untrackedDeliverables).toEqual([
      { id: "del_untracked", label: "Elena Costa, LinkedIn" },
    ]);
    expect(vm.postsPublished).toEqual({ published: 3, total: 4 });
    expect(vm.targetDateIso).toBe("2026-11-15T00:00:00.000Z");

    expect(vm.chartDays).toHaveLength(3);
    expect(vm.chartDays[0]).toEqual({
      day: "2026-11-09",
      isToday: false,
      isFuture: false,
      clicksByDeliverable: {
        del_earliest: 200,
        del_later: 0,
        del_unpub_tracked: 0,
      },
      publishedMarkers: [
        {
          deliverableId: "del_earliest",
          label: "Priya Raman, YouTube",
          color: DELIVERABLE_PALETTE[0],
        },
      ],
    });
    expect(vm.chartDays[2]).toMatchObject({
      day: "2026-11-11",
      isToday: true,
      isFuture: false,
      clicksByDeliverable: {
        del_earliest: 30,
        del_later: 50,
        del_unpub_tracked: 20,
      },
      publishedMarkers: [
        {
          deliverableId: "del_untracked",
          label: "Elena Costa, LinkedIn",
          color: null,
        },
      ],
    });
  });

  it("recomputes visible total, label, and axis max when hiding deliverables, and shows all when hiding the last visible one", () => {
    const vm = buildBrandCampaignViewModel(makeDetail(), TODAY);
    const allIds = vm.trackedDeliverables.map((d) => d.id);

    const initial = computeVisibleClicksSummary(
      vm.trackedDeliverables,
      vm.chartDays,
      new Set(),
    );
    expect(initial).toEqual({
      visibleTotalClicks: 470,
      visibleCount: 3,
      totalTrackedCount: 3,
      scaleMax: 250,
      isFiltered: false,
      clicksLabel: "Clicks",
    });

    const hideEarliest = toggleHiddenDeliverable(
      new Set(),
      "del_earliest",
      allIds,
    );
    const filtered = computeVisibleClicksSummary(
      vm.trackedDeliverables,
      vm.chartDays,
      hideEarliest,
    );
    expect(filtered).toEqual({
      visibleTotalClicks: 170,
      visibleCount: 2,
      totalTrackedCount: 3,
      scaleMax: 100,
      isFiltered: true,
      clicksLabel: "Clicks, 2 of 3 posts",
    });

    const hideTwo = toggleHiddenDeliverable(hideEarliest, "del_later", allIds);
    expect([...hideTwo]).toEqual(["del_earliest", "del_later"]);

    const hideLastShowsAll = toggleHiddenDeliverable(
      hideTwo,
      "del_unpub_tracked",
      allIds,
    );
    expect(hideLastShowsAll.size).toBe(0);

    const revealed = revealDeliverable(hideTwo, "del_earliest");
    expect([...revealed]).toEqual(["del_later"]);
  });

  it("produces empty chartDays when no deliverable has a tracked link", () => {
    const detail = makeDetail();
    detail.campaign.lineItems = detail.campaign.lineItems.slice(3);
    detail.dailyClicks = [];

    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.trackedDeliverables).toEqual([]);
    expect(vm.chartDays).toEqual([]);
  });

  it("hides the chart when activatedAt is missing", () => {
    const detail = makeDetail();
    detail.campaign.activatedAt = null;
    const vm = buildBrandCampaignViewModel(detail, TODAY);

    expect(vm.chartDays).toEqual([]);
  });

  it("stops the chart on completedAt for a completed campaign", () => {
    const detail = makeDetail();
    detail.campaign.status = "completed";
    detail.campaign.activatedAt = new Date("2026-11-09T08:00:00.000Z");
    detail.campaign.completedAt = new Date("2026-11-10T18:00:00.000Z");

    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.chartDays.map((d) => d.day)).toEqual([
      "2026-11-09",
      "2026-11-10",
    ]);
  });

  it("extends active campaign chartDays to the latest deliverable deadline with empty future days", () => {
    const detail = makeDetail();
    const target = detail.campaign.lineItems[1].deliverable;
    if (target) {
      target.deadline = new Date("2026-11-13T00:00:00.000Z");
    }

    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.chartDays.map((d) => d.day)).toEqual([
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
    ]);
    expect(vm.chartDays[3]).toMatchObject({
      day: "2026-11-12",
      isFuture: true,
      isToday: false,
      clicksByDeliverable: {
        del_earliest: 0,
        del_later: 0,
        del_unpub_tracked: 0,
      },
    });
    expect(vm.chartDays[4]).toMatchObject({
      day: "2026-11-13",
      isFuture: true,
      isToday: false,
    });
  });

  it("marks an unpublished post past its deadline as overdue and exposes deadlineIso", () => {
    const detail = makeDetail();
    const target = detail.campaign.lineItems[1].deliverable;
    if (target) {
      target.deadline = new Date("2026-11-10T00:00:00.000Z");
    }

    const vm = buildBrandCampaignViewModel(detail, TODAY);
    const overduePost = vm.posts.find((p) => p.id === "del_unpub_tracked");
    expect(overduePost).toMatchObject({
      status: "overdue",
      deadlineIso: "2026-11-10T00:00:00.000Z",
    });
  });

  it("handles a campaign with no deliverables", () => {
    const detail = makeDetail();
    detail.campaign.lineItems = [];
    detail.dailyClicks = [];

    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.posts).toEqual([]);
    expect(vm.postsPublished).toEqual({ published: 0, total: 0 });
    expect(vm.trackedDeliverables).toEqual([]);
    expect(vm.untrackedDeliverables).toEqual([]);
    expect(vm.chartDays).toEqual([]);
  });
});

describe("buildBrandCampaignViewModel posts and invoice", () => {
  function makeDetail(): BrandCampaignDetailData {
    return {
      campaign: {
        id: "cmp_done",
        name: "Vector search webinar",
        status: "completed",
        currency: "EUR",
        targetDate: new Date("2026-09-01T00:00:00.000Z"),
        activatedAt: new Date("2026-09-01T00:00:00.000Z"),
        completedAt: new Date("2026-09-25T00:00:00.000Z"),
        invoices: [
          {
            id: "inv_paid",
            stripeInvoiceStatus: "paid",
            stripeInvoiceAmountDue: 640000,
            stripeInvoiceDueDate: new Date("2026-10-25T00:00:00.000Z"),
            stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/paid",
            stripeInvoiceCurrency: "eur",
            stripeInvoiceNumber: "EGG-0007",
            currency: "EUR",
          },
        ],
        lineItems: [
          {
            id: "li_unpub",
            creator: { organization: { name: "Marcus Lee" } },
            deliverable: {
              id: "del_unpub_untracked",
              description: "",
              publishedUrl: null,
              publishedAt: null,
              deadline: null,
              status: "pending" as const,
              channel: { platform: "youtube" },
              trackedLink: null,
            },
          },
          {
            id: "li_pub",
            creator: { organization: { name: "Elena Costa" } },
            deliverable: {
              id: "del_pub_untracked",
              description: "",
              publishedUrl: "https://linkedin.com/posts/1",
              publishedAt: new Date("2026-09-05T00:00:00.000Z"),
              deadline: null,
              status: "pending" as const,
              channel: { platform: "linkedin" },
              trackedLink: null,
            },
          },
        ],
      },
      dailyClicks: [],
    };
  }

  it("lists only published posts as not tracked", () => {
    const vm = buildBrandCampaignViewModel(makeDetail(), TODAY);
    expect(vm.untrackedDeliverables).toEqual([
      { id: "del_pub_untracked", label: "Elena Costa, LinkedIn" },
    ]);
  });

  it("links a paid invoice with its number and status", () => {
    const vm = buildBrandCampaignViewModel(makeDetail(), TODAY);
    expect(vm.invoiceNotice).toBeNull();
    expect(vm.invoice).toEqual({
      number: "EGG-0007",
      status: "paid",
      hostedUrl: "https://invoice.stripe.com/i/paid",
    });
  });

  it("has no invoice link before the invoice is finalized", () => {
    const detail = makeDetail();
    detail.campaign.invoices = [];
    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.invoice).toBeNull();
  });

  it.each(["draft", "void"])(
    "has no invoice link for a %s invoice",
    (status) => {
      const detail = makeDetail();
      detail.campaign.invoices[0].stripeInvoiceStatus = status;
      expect(buildBrandCampaignViewModel(detail, TODAY).invoice).toBeNull();
    },
  );

  it("marks an open invoice past its due date as overdue", () => {
    const detail = makeDetail();
    detail.campaign.invoices[0].stripeInvoiceStatus = "open";
    const vm = buildBrandCampaignViewModel(detail, TODAY);
    expect(vm.invoice).toMatchObject({ status: "overdue" });
  });
});

describe("buildBrandCampaignListRows", () => {
  it("places active campaigns before completed, deduplicates creators, and preserves targetDate and post counts", () => {
    const items: BrandCampaignListItem[] = [
      {
        id: "cmp_done",
        name: "Q3 Launch",
        status: "completed",
        targetDate: null,
        lineItems: [
          {
            id: "li_1",
            creator: { organization: { name: "Ada" } },
            deliverable: { publishedUrl: "https://a.test" },
          },
        ],
      },
      {
        id: "cmp_active",
        name: "Vectorbase 2.0 launch",
        status: "active",
        targetDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [
          {
            id: "li_2",
            creator: { organization: { name: "Priya Raman" } },
            deliverable: { publishedUrl: "https://a.test" },
          },
          {
            id: "li_3",
            creator: { organization: { name: "Priya Raman" } },
            deliverable: { publishedUrl: null },
          },
          {
            id: "li_4",
            creator: { organization: { name: "Jonas Weber" } },
            deliverable: { publishedUrl: "https://b.test" },
          },
        ],
      },
    ];

    const rows = buildBrandCampaignListRows(items);
    expect(rows.map((r) => r.id)).toEqual(["cmp_active", "cmp_done"]);
    expect(rows[0]).toMatchObject({
      targetDateIso: "2026-10-20T00:00:00.000Z",
      creators: ["Priya Raman", "Jonas Weber"],
      postsPublished: { published: 2, total: 3 },
    });
    expect(rows[1].targetDateIso).toBeNull();
  });
});

describe("segmentFillOpacity", () => {
  const today = { isToday: true };
  const pastDay = { isToday: false };

  it("draws today's segment in the same color as its legend chip", () => {
    expect(
      segmentFillOpacity({
        deliverableId: "del_sofia",
        day: today,
        selectedDeliverableId: null,
      }),
    ).toBe(1);
  });

  it("fades only the segments of deliverables that are not selected", () => {
    expect(
      segmentFillOpacity({
        deliverableId: "del_sofia",
        day: pastDay,
        selectedDeliverableId: "del_sofia",
      }),
    ).toBe(1);
    expect(
      segmentFillOpacity({
        deliverableId: "del_priya",
        day: today,
        selectedDeliverableId: "del_sofia",
      }),
    ).toBe(0.2);
  });
});
