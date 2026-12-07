import { beforeEach, describe, expect, it, vi } from "vitest";
import BrandLayout from "@/app/admin/brands/[id]/layout";
import DeliverableLayout from "@/app/admin/campaigns/[id]/deliverables/[deliverableId]/layout";
import CreatorLayout from "@/app/admin/creators/[id]/layout";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

vi.mock("@/lib/prisma");
vi.mock("@/lib/auth-helpers", () => ({ requireAdmin: vi.fn() }));

const ID = "a".repeat(24);
const OTHER = "b".repeat(24);

beforeEach(() => vi.resetAllMocks());

describe.each([
  ["brand", BrandLayout, () => db.brand.findUnique],
  ["creator", CreatorLayout, () => db.creator.findUnique],
])("%s layout", (_, Layout, find) => {
  it("looks the record up by its unique organization id", async () => {
    resolve(find(), { id: OTHER });
    await Layout({ children: null, params: Promise.resolve({ id: ID }) });
    expect(find()).toHaveBeenCalledWith({
      where: { organizationId: ID },
      select: { id: true },
    });
  });
});

describe("deliverable layout", () => {
  const render = () =>
    DeliverableLayout({
      children: "page",
      params: Promise.resolve({ id: ID, deliverableId: OTHER }),
    });

  it("passes a deliverable of this campaign", async () => {
    resolve(db.deliverable.findUnique, { lineItem: { campaignId: ID } });
    await expect(render()).resolves.toBe("page");
  });

  it("answers 404 for a deliverable of another campaign", async () => {
    resolve(db.deliverable.findUnique, { lineItem: { campaignId: OTHER } });
    await expect(render()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
