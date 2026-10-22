import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { listPayouts } from "@/api/db";
import { apiKeyAuth } from "@/api/middleware/api-key-auth";
import { listQuerySchema } from "@/api/routes/campaigns";
import {
  apiKeyErrorResponses,
  notFound,
  notFoundResponse,
  validationErrorResponse,
} from "@/api/utils/errors";
import { validateResponse } from "@/api/utils/validate-response";

const payoutExample = {
  id: "6650f1c2a4b3c2d1e0f9a8d3",
  campaign: { id: "6650f1c2a4b3c2d1e0f9a8b7", name: "Spring launch" },
  status: "released",
  transferAmount: 50_000,
  transferCurrency: "eur",
  landedAmount: 54_120,
  landedCurrency: "usd",
  selfBilledInvoice: {
    number: "SB-0007",
    pdfUrl: "https://pay.stripe.com/invoice/acct_123/test_def/pdf",
  },
  createdAt: "2026-03-09T09:00:00.000Z",
};

const cents = (description: string) =>
  z
    .number()
    .int()
    .nullable()
    .openapi({
      description: `${description} In cents. Null until the transfer is made.`,
    });

const currency = (description: string) =>
  z
    .string()
    .nullable()
    .openapi({
      description: `${description} ISO 4217 code. Null until the transfer is made.`,
    });

const payoutSchema = z
  .object({
    id: z.string(),
    campaign: z.object({ id: z.string(), name: z.string() }),
    status: z.enum(["pending", "released"]).openapi({
      description:
        "`released` when Eggflame has sent the transfer. Otherwise `pending`.",
    }),
    transferAmount: cents("The amount Eggflame sent to your Stripe account."),
    transferCurrency: currency("The currency of the transfer."),
    landedAmount: cents(
      "The amount that landed in your Stripe account, after any currency conversion.",
    ),
    landedCurrency: currency("The currency of the landed amount."),
    selfBilledInvoice: z
      .object({
        number: z.string().nullable(),
        pdfUrl: z
          .string()
          .nullable()
          .openapi({ description: "The invoice as a PDF file." }),
      })
      .nullable()
      .openapi({
        description:
          "The self-billed invoice Eggflame issued on your behalf. Null until it exists.",
      }),
    createdAt: z.iso.datetime(),
  })
  .openapi("Payout", { example: payoutExample });

const payoutListSchema = z
  .object({
    data: z.array(payoutSchema),
    nextCursor: z.string().nullable().openapi({
      description:
        "Pass as `cursor` to get the next page. It is null on the last page.",
    }),
  })
  .openapi("PayoutList", {
    example: { data: [payoutExample], nextCursor: null },
  });

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/payouts",
    summary: "List payouts",
    operationId: "listPayouts",
    description:
      "Returns the payouts of the creator that owns the API key, newest first. Amounts are the values Stripe reports for the transfer. Brand keys get 404.",
    tags: ["Payouts"],
    middleware: [apiKeyAuth],
    request: { query: listQuerySchema },
    responses: {
      200: {
        description: "A page of payouts.",
        content: { "application/json": { schema: payoutListSchema } },
      },
      ...apiKeyErrorResponses,
      ...notFoundResponse,
      ...validationErrorResponse,
    },
  }),
  async (c) => {
    const { cursor, pageSize } = c.req.valid("query");
    const page = await listPayouts({
      organizationId: c.var.organizationId,
      kind: c.var.kind,
      cursor,
      pageSize,
    });

    if (!page) return c.json(notFound, 404);

    return c.json(validateResponse(page, payoutListSchema), 200);
  },
);

export const payoutsRouter = app;
