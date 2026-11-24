import { describe, expect, it } from "vitest";
import {
  campaignDateSchema,
  campaignStatusSchema,
  createCampaignSchema,
  createLineItemSchema,
  formatCampaignDateInput,
  getCampaignsSchema,
  parseCampaignDate,
  paymentTermsDaysSchema,
  platformFeePercentSchema,
  transitionCampaignStatusSchema,
  updateCampaignSchema,
  updateLineItemSnapshotSchema,
} from "./schema";

describe("campaignStatusSchema", () => {
  it.each([
    "draft",
    "active",
    "completed",
    "cancelled",
  ])("accepts %s", (status) => {
    expect(campaignStatusSchema.safeParse(status).success).toBe(true);
  });

  it.each(["archived", "Draft", ""])("rejects %s", (status) => {
    expect(campaignStatusSchema.safeParse(status).success).toBe(false);
  });
});

describe("getCampaignsSchema pageSize", () => {
  it("coerces a numeric string", () => {
    const result = getCampaignsSchema.safeParse({ pageSize: "50" });
    expect(result.success).toBe(true);
    expect(result.data?.pageSize).toBe(50);
  });

  it("accepts the boundaries 1 and 100", () => {
    expect(getCampaignsSchema.safeParse({ pageSize: "1" }).data?.pageSize).toBe(
      1,
    );
    expect(
      getCampaignsSchema.safeParse({ pageSize: "100" }).data?.pageSize,
    ).toBe(100);
  });

  it("rejects '0' after coercion", () => {
    const result = getCampaignsSchema.safeParse({ pageSize: "0" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["pageSize"]);
  });

  it("rejects 101, above the max", () => {
    expect(getCampaignsSchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });

  it("rejects a non-numeric string, which coerces to NaN", () => {
    const result = getCampaignsSchema.safeParse({ pageSize: "abc" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.code).toBe("invalid_type");
  });

  it("is optional, so an empty query parses", () => {
    const result = getCampaignsSchema.safeParse({});
    expect(result.success).toBe(true);
    expect(result.data?.pageSize).toBeUndefined();
  });

  it("accepts the nullable cursor/order/sort/q fields", () => {
    const result = getCampaignsSchema.safeParse({
      cursor: null,
      order: "desc",
      sort: "createdAt",
      q: null,
      expand: ["brand"],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an unknown expand target", () => {
    expect(getCampaignsSchema.safeParse({ expand: ["creator"] }).success).toBe(
      false,
    );
  });
});

describe("createLineItemSchema", () => {
  it("accepts the minimum amount of 0.01 major units", () => {
    expect(
      createLineItemSchema.safeParse({ amount: 0.01, creatorId: "cr_1" })
        .success,
    ).toBe(true);
  });

  it("rejects an amount of 0", () => {
    const result = createLineItemSchema.safeParse({
      amount: 0,
      creatorId: "cr_1",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Amount must be at least 0.01",
    );
  });

  it("rejects a negative amount", () => {
    expect(
      createLineItemSchema.safeParse({ amount: -1, creatorId: "cr_1" }).success,
    ).toBe(false);
  });

  it("requires a creator", () => {
    const result = createLineItemSchema.safeParse({
      amount: 10,
      creatorId: "",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Creator is required");
  });

  it("leaves the description optional", () => {
    const result = createLineItemSchema.safeParse({
      amount: 10,
      creatorId: "cr_1",
    });
    expect(result.data?.description).toBeUndefined();
  });
});

describe("createCampaignSchema platformFeeAmount", () => {
  it("accepts 0, the minimum", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      platformFeeAmount: 0,
    });
    expect(result.success).toBe(true);
    expect(result.data?.platformFeeAmount).toBe(0);
  });

  it("rejects a negative fee", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      platformFeeAmount: -0.01,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Fee must be non-negative");
  });

  it("requires a name", () => {
    const result = createCampaignSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Name is required");
  });

  it("accepts nested line items", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      lineItems: [{ amount: 250, creatorId: "cr_1" }],
    });
    expect(result.success).toBe(true);
  });

  it("propagates line item errors with an indexed path", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      lineItems: [{ amount: 0, creatorId: "cr_1" }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["lineItems", 0, "amount"]);
  });
});

describe("platformFeePercentSchema", () => {
  it.each([0, 25, 12.5, 33.33, 100])("accepts %s", (value) => {
    expect(platformFeePercentSchema.safeParse(value).success).toBe(true);
  });

  it.each([-1, 100.01])("rejects %s as out of range", (value) => {
    const result = platformFeePercentSchema.safeParse(value);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Percentage must be between 0 and 100",
    );
  });

  it("rejects more than two decimals", () => {
    const result = platformFeePercentSchema.safeParse(12.345);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Use at most two decimals");
  });
});

describe("platformFeePercent on the campaign schemas", () => {
  it("accepts null on create, meaning a fixed amount", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      platformFeePercent: null,
    });
    expect(result.success).toBe(true);
    expect(result.data?.platformFeePercent).toBeNull();
  });

  it("accepts a percentage on update", () => {
    const result = updateCampaignSchema.safeParse({ platformFeePercent: 25 });
    expect(result.success).toBe(true);
    expect(result.data?.platformFeePercent).toBe(25);
  });

  it("rejects an out-of-range percentage on update", () => {
    const result = updateCampaignSchema.safeParse({ platformFeePercent: 150 });
    expect(result.success).toBe(false);
  });
});

describe("paymentTermsDaysSchema", () => {
  it.each([0, 14, 30, 365])("accepts %s", (value) => {
    expect(paymentTermsDaysSchema.safeParse(value).success).toBe(true);
  });

  it.each([-1, 366])("rejects %s as out of range", (value) => {
    const result = paymentTermsDaysSchema.safeParse(value);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Payment terms must be between 0 and 365 days",
    );
  });

  it("rejects a fraction of a day", () => {
    const result = paymentTermsDaysSchema.safeParse(14.5);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Use whole days");
  });
});

describe("paymentTermsDays on the campaign schemas", () => {
  it("accepts terms on create", () => {
    const result = createCampaignSchema.safeParse({
      name: "Spring push",
      paymentTermsDays: 14,
    });
    expect(result.success).toBe(true);
    expect(result.data?.paymentTermsDays).toBe(14);
  });

  it("accepts null on update, meaning the brand's terms", () => {
    const result = updateCampaignSchema.safeParse({ paymentTermsDays: null });
    expect(result.success).toBe(true);
    expect(result.data?.paymentTermsDays).toBeNull();
  });
});

describe("updateLineItemSnapshotSchema", () => {
  it("accepts a row without an id (an insert)", () => {
    const result = updateLineItemSnapshotSchema.safeParse({
      amount: 10,
      creatorId: "cr_1",
    });
    expect(result.success).toBe(true);
    expect(result.data?.id).toBeUndefined();
  });

  it("accepts a row with an id (an update)", () => {
    const result = updateLineItemSnapshotSchema.safeParse({
      id: "li_1",
      amount: 10,
      creatorId: "cr_1",
    });
    expect(result.data?.id).toBe("li_1");
  });

  it("still enforces the 0.01 minimum amount", () => {
    expect(
      updateLineItemSnapshotSchema.safeParse({
        id: "li_1",
        amount: 0,
        creatorId: "cr_1",
      }).success,
    ).toBe(false);
  });
});

describe("transitionCampaignStatusSchema", () => {
  it("accepts a campaign id plus a known status", () => {
    expect(
      transitionCampaignStatusSchema.safeParse({
        campaignId: "cmp_1",
        newStatus: "active",
      }).success,
    ).toBe(true);
  });

  it("rejects an unknown status", () => {
    expect(
      transitionCampaignStatusSchema.safeParse({
        campaignId: "cmp_1",
        newStatus: "paused",
      }).success,
    ).toBe(false);
  });
});

describe("campaignDateSchema & helpers", () => {
  it("accepts YYYY-MM-DD dates and rejects invalid strings", () => {
    expect(campaignDateSchema.safeParse("2026-10-20").success).toBe(true);
    expect(campaignDateSchema.safeParse("20-10-2026").success).toBe(false);
    expect(campaignDateSchema.safeParse("").success).toBe(false);
  });

  it("parses and formats UTC campaign dates", () => {
    const parsed = parseCampaignDate("2026-10-20");
    expect(parsed?.toISOString()).toBe("2026-10-20T00:00:00.000Z");
    expect(formatCampaignDateInput(parsed)).toBe("2026-10-20");
    expect(parseCampaignDate(null)).toBeNull();
    expect(formatCampaignDateInput(null)).toBe("");
  });
});

describe("campaign period", () => {
  it("accepts a one-day campaign", () => {
    expect(
      createCampaignSchema.safeParse({
        name: "Spring push",
        startDate: "2026-11-01",
        endDate: "2026-11-01",
      }).success,
    ).toBe(true);
  });

  it.each([
    ["createCampaignSchema", createCampaignSchema, { name: "Spring push" }],
    ["updateCampaignSchema", updateCampaignSchema, {}],
  ])("%s rejects an end date before the start date", (_name, schema, base) => {
    const result = schema.safeParse({
      ...base,
      startDate: "2026-11-10",
      endDate: "2026-11-09",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["endDate"],
        message: "End date must be on or after the start date",
      }),
    ]);
  });

  it.each([
    ["createCampaignSchema", createCampaignSchema, { name: "Spring push" }],
    ["updateCampaignSchema", updateCampaignSchema, {}],
  ])("%s keeps the dates optional", (_name, schema, base) => {
    expect(schema.safeParse(base).success).toBe(true);
    expect(
      schema.safeParse({ ...base, startDate: "2026-11-10", endDate: null })
        .success,
    ).toBe(true);
  });
});
