import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { listInvoices } from "@/api/db";
import { apiKeyAuth } from "@/api/middleware/api-key-auth";
import { listQuerySchema } from "@/api/routes/campaigns";
import {
  apiKeyErrorResponses,
  notFound,
  notFoundResponse,
  validationErrorResponse,
} from "@/api/utils/errors";
import { validateResponse } from "@/api/utils/validate-response";

const invoiceExample = {
  id: "6650f1c2a4b3c2d1e0f9a8c1",
  campaign: { id: "6650f1c2a4b3c2d1e0f9a8b7", name: "Spring launch" },
  status: "paid",
  number: "EGG-0042",
  currency: "EUR",
  amountDue: 121_000,
  amountPaid: 121_000,
  tax: 21_000,
  hostedUrl: "https://invoice.stripe.com/i/acct_123/test_abc",
  pdfUrl: "https://pay.stripe.com/invoice/acct_123/test_abc/pdf",
  dueDate: "2026-04-01T00:00:00.000Z",
  paidAt: "2026-03-20T10:00:00.000Z",
  voidedAt: null,
  createdAt: "2026-03-09T09:00:00.000Z",
};

const cents = (description: string) =>
  z
    .number()
    .int()
    .nullable()
    .openapi({
      description: `${description} In cents. Null until Stripe provides it.`,
    });

const invoiceSchema = z
  .object({
    id: z.string(),
    campaign: z.object({ id: z.string(), name: z.string() }),
    status: z.string().openapi({
      description:
        "The Stripe invoice status: `open`, `paid`, `void` or `uncollectible`.",
    }),
    number: z
      .string()
      .nullable()
      .openapi({ description: "The invoice number on the Stripe invoice." }),
    currency: z.string().openapi({ description: "ISO 4217 currency code." }),
    amountDue: cents("The total amount due, tax included."),
    amountPaid: cents("The amount paid so far."),
    tax: cents("The tax on the invoice."),
    hostedUrl: z
      .string()
      .nullable()
      .openapi({ description: "The Stripe page where the brand pays." }),
    pdfUrl: z
      .string()
      .nullable()
      .openapi({ description: "The invoice as a PDF file." }),
    dueDate: z.iso.datetime().nullable(),
    paidAt: z.iso.datetime().nullable(),
    voidedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .openapi("Invoice", { example: invoiceExample });

const invoiceListSchema = z
  .object({
    data: z.array(invoiceSchema),
    nextCursor: z.string().nullable().openapi({
      description:
        "Pass as `cursor` to get the next page. It is null on the last page.",
    }),
  })
  .openapi("InvoiceList", {
    example: { data: [invoiceExample], nextCursor: null },
  });

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/invoices",
    summary: "List invoices",
    operationId: "listInvoices",
    description:
      "Returns the invoices of the brand that owns the API key, newest first. Amounts are the values on the Stripe invoice. Draft invoices are never included. A voided invoice stays in the list with status `void`. Creator keys get 404.",
    tags: ["Invoices"],
    middleware: [apiKeyAuth],
    request: { query: listQuerySchema },
    responses: {
      200: {
        description: "A page of invoices.",
        content: { "application/json": { schema: invoiceListSchema } },
      },
      ...apiKeyErrorResponses,
      ...notFoundResponse,
      ...validationErrorResponse,
    },
  }),
  async (c) => {
    const { cursor, pageSize } = c.req.valid("query");
    const page = await listInvoices({
      organizationId: c.var.organizationId,
      kind: c.var.kind,
      cursor,
      pageSize,
    });

    if (!page) return c.json(notFound, 404);

    return c.json(validateResponse(page, invoiceListSchema), 200);
  },
);

export const invoicesRouter = app;
