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

const invoiceRow = (id: string) => ({
  id,
  currency: "EUR",
  createdAt: new Date("2026-03-09T09:00:00.000Z"),
  stripeInvoiceNumber: "EGG-0042",
  stripeInvoiceStatus: "void",
  stripeInvoiceAmountDue: 121_000,
  stripeInvoiceAmountPaid: 0,
  stripeInvoiceTax: null,
  stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/x",
  stripeInvoicePdf: null,
  stripeInvoiceDueDate: new Date("2026-04-01T00:00:00.000Z"),
  stripeInvoicePaidAt: null,
  stripeInvoiceVoidedAt: new Date("2026-03-10T09:00:00.000Z"),
  campaign: { id: "c1", name: "Spring launch" },
});

const list = (query = "") =>
  app.request(`/api/v0/invoices${query}`, { headers: authorization });

describe("GET /invoices", () => {
  beforeEach(() => {
    vi.mocked(db.invoice.findMany).mockReset();
  });

  it("lists the brand's non-draft invoices with Stripe amounts", async () => {
    asKind("brand");
    resolve(db.invoice.findMany, [invoiceRow("i1")]);

    const response = await list();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: [
        {
          id: "i1",
          campaign: { id: "c1", name: "Spring launch" },
          status: "void",
          number: "EGG-0042",
          currency: "EUR",
          amountDue: 121_000,
          amountPaid: 0,
          tax: null,
          hostedUrl: "https://invoice.stripe.com/i/x",
          pdfUrl: null,
          dueDate: "2026-04-01T00:00:00.000Z",
          paidAt: null,
          voidedAt: "2026-03-10T09:00:00.000Z",
          createdAt: "2026-03-09T09:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
    expect(db.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          brand: { organizationId: "org_1" },
          stripeInvoiceStatus: { notIn: ["draft"], not: null },
        },
        orderBy: { id: "desc" },
        take: 26,
      }),
    );
  });

  it("returns a cursor when more rows exist and reads after it", async () => {
    asKind("brand");
    resolve(db.invoice.findMany, [
      invoiceRow("i3"),
      invoiceRow("i2"),
      invoiceRow("i1"),
    ]);

    const cursor = "6650f1c2a4b3c2d1e0f9a8b7";
    const body = await (await list(`?pageSize=2&cursor=${cursor}`)).json();

    expect(body.nextCursor).toBe("i2");
    expect(db.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { lt: cursor } }),
        take: 3,
      }),
    );
  });

  it("returns 404 for a creator key without querying", async () => {
    asKind("creator");

    const response = await list();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
    expect(db.invoice.findMany).not.toHaveBeenCalled();
  });

  it("returns 422 for an invalid page size", async () => {
    asKind("brand");

    const response = await list("?pageSize=101");

    expect(response.status).toBe(422);
    expect(db.invoice.findMany).not.toHaveBeenCalled();
  });

  it("documents the endpoint with its schema and an example", async () => {
    const doc = await (await app.request("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/invoices"].get;

    expect(operation.operationId).toBe("listInvoices");
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["200", "401", "404", "422", "429"]),
    );
    expect(doc.components.schemas.Invoice.example).toMatchObject({
      status: "paid",
      amountDue: 121_000,
    });
  });
});
