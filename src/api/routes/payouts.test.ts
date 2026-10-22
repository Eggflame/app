import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { app } from "@/api/app";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const authorization = { authorization: "Bearer key" };

const asKind = (kind: "brand" | "creator") => {
  resolve(auth.api.verifyApiKey, {
    valid: true,
    error: null,
    key: { referenceId: "org_1" },
  });
  resolve(db.organization.findUnique, {
    brand: kind === "brand" ? { id: "brand_1" } : null,
    creator: kind === "creator" ? { id: "creator_1" } : null,
  });
};

const pendingRow = (id: string) => ({
  id,
  createdAt: new Date("2026-03-09T09:00:00.000Z"),
  stripeTransferId: null,
  stripeTransferAmount: null,
  stripeTransferCurrency: null,
  creatorCurrencyAmount: null,
  creatorCurrency: null,
  campaign: { id: "c1", name: "Spring launch" },
  selfBilledInvoice: null,
});

const releasedRow = (id: string) => ({
  ...pendingRow(id),
  stripeTransferId: "tr_1",
  stripeTransferAmount: 50_000,
  stripeTransferCurrency: "eur",
  creatorCurrencyAmount: 54_120,
  creatorCurrency: "usd",
  selfBilledInvoice: {
    stripeInvoiceNumber: "SB-0007",
    stripeInvoicePdf: "https://pay.stripe.com/pdf",
  },
});

const list = (query = "") =>
  app.request(`/api/v0/payouts${query}`, { headers: authorization });

describe("GET /payouts", () => {
  beforeEach(() => {
    vi.mocked(db.payout.findMany).mockReset();
  });

  it("lists the creator's payouts with Stripe transfer values", async () => {
    asKind("creator");
    resolve(db.payout.findMany, [releasedRow("p2"), pendingRow("p1")]);

    const response = await list();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: [
        {
          id: "p2",
          campaign: { id: "c1", name: "Spring launch" },
          status: "released",
          transferAmount: 50_000,
          transferCurrency: "eur",
          landedAmount: 54_120,
          landedCurrency: "usd",
          selfBilledInvoice: {
            number: "SB-0007",
            pdfUrl: "https://pay.stripe.com/pdf",
          },
          createdAt: "2026-03-09T09:00:00.000Z",
        },
        {
          id: "p1",
          campaign: { id: "c1", name: "Spring launch" },
          status: "pending",
          transferAmount: null,
          transferCurrency: null,
          landedAmount: null,
          landedCurrency: null,
          selfBilledInvoice: null,
          createdAt: "2026-03-09T09:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
    expect(db.payout.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { lineItem: { creator: { organizationId: "org_1" } } },
        orderBy: { id: "desc" },
        take: 26,
      }),
    );
  });

  it("returns a cursor when more rows exist and reads after it", async () => {
    asKind("creator");
    resolve(db.payout.findMany, [
      pendingRow("p3"),
      pendingRow("p2"),
      pendingRow("p1"),
    ]);

    const cursor = "6650f1c2a4b3c2d1e0f9a8b7";
    const body = await (await list(`?pageSize=2&cursor=${cursor}`)).json();

    expect(body.nextCursor).toBe("p2");
    expect(db.payout.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { lt: cursor } }),
        take: 3,
      }),
    );
  });

  it("returns 404 for a brand key without querying", async () => {
    asKind("brand");

    const response = await list();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
    expect(db.payout.findMany).not.toHaveBeenCalled();
  });

  it("returns 422 for an invalid page size", async () => {
    asKind("creator");

    const response = await list("?pageSize=101");

    expect(response.status).toBe(422);
    expect(db.payout.findMany).not.toHaveBeenCalled();
  });

  it("documents the endpoint with its schema and an example", async () => {
    const doc = await (await app.request("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/payouts"].get;

    expect(operation.operationId).toBe("listPayouts");
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["200", "401", "404", "422", "429"]),
    );
    expect(doc.components.schemas.Payout.example).toMatchObject({
      status: "released",
      transferAmount: 50_000,
    });
  });
});
