import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import {
  findCampaign,
  listCampaigns,
  VISIBLE_CAMPAIGN_STATUSES,
} from "@/api/db";
import { apiKeyAuth } from "@/api/middleware/api-key-auth";
import {
  deliverableExample,
  deliverableSchema,
  idParamSchema,
} from "@/api/routes/deliverables";
import {
  apiKeyErrorResponses,
  notFound,
  notFoundResponse,
  validationErrorResponse,
} from "@/api/utils/errors";
import { validateResponse } from "@/api/utils/validate-response";

const campaignExample = {
  id: "6650f1c2a4b3c2d1e0f9a8b7",
  name: "Spring launch",
  status: "active" as const,
  brand: { id: "6650f1c2a4b3c2d1e0f9a8b0", name: "Acme" },
  currency: "EUR",
  brief: "## Goal\n\nShow the new release to a technical audience.",
  createdAt: "2026-03-02T09:00:00.000Z",
  activatedAt: "2026-03-09T09:00:00.000Z",
  completedAt: null,
};

const campaignSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    status: z.enum(VISIBLE_CAMPAIGN_STATUSES),
    brand: z.object({ id: z.string(), name: z.string() }),
    currency: z.string().openapi({ description: "ISO 4217 currency code." }),
    brief: z
      .string()
      .nullable()
      .openapi({ description: "The campaign brief as Markdown." }),
    createdAt: z.iso.datetime(),
    activatedAt: z.iso.datetime().nullable(),
    completedAt: z.iso.datetime().nullable(),
  })
  .openapi("Campaign", { example: campaignExample });

const campaignListSchema = z
  .object({
    data: z.array(campaignSchema),
    nextCursor: z.string().nullable().openapi({
      description:
        "Pass as `cursor` to get the next page. It is null on the last page.",
    }),
  })
  .openapi("CampaignList", {
    example: { data: [campaignExample], nextCursor: null },
  });

const campaignDetailSchema = campaignSchema
  .extend({ deliverables: z.array(deliverableSchema) })
  .openapi("CampaignDetail", {
    example: { ...campaignExample, deliverables: [deliverableExample] },
  });

export const listQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^[0-9a-f]{24}$/, "Invalid cursor")
    .optional()
    .openapi({
      description: "The `nextCursor` value from the previous page.",
      example: "6650f1c2a4b3c2d1e0f9a8b7",
    }),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .openapi({ description: "Records per page, 1 to 100.", example: 25 }),
});

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/campaigns",
    summary: "List campaigns",
    operationId: "listCampaigns",
    description:
      "Returns the campaigns visible to the organization that owns the API key, newest first. A brand sees its own campaigns. A creator sees the campaigns where it has a deliverable. Draft campaigns are never included.",
    tags: ["Campaigns"],
    middleware: [apiKeyAuth],
    request: { query: listQuerySchema },
    responses: {
      200: {
        description: "A page of campaigns.",
        content: { "application/json": { schema: campaignListSchema } },
      },
      ...apiKeyErrorResponses,
      ...validationErrorResponse,
    },
  }),
  async (c) => {
    const { cursor, pageSize } = c.req.valid("query");
    const page = await listCampaigns({
      organizationId: c.var.organizationId,
      kind: c.var.kind,
      cursor,
      pageSize,
    });

    return c.json(validateResponse(page, campaignListSchema), 200);
  },
);

app.openapi(
  createRoute({
    method: "get",
    path: "/campaigns/{id}",
    summary: "Get a campaign",
    operationId: "getCampaign",
    description:
      "Returns one campaign visible to the organization that owns the API key, with its deliverables. A brand sees every deliverable on the campaign. A creator sees only its own deliverables. Draft campaigns are not found.",
    tags: ["Campaigns"],
    middleware: [apiKeyAuth],
    request: { params: idParamSchema },
    responses: {
      200: {
        description: "The campaign with its deliverables.",
        content: { "application/json": { schema: campaignDetailSchema } },
      },
      ...apiKeyErrorResponses,
      ...notFoundResponse,
    },
  }),
  async (c) => {
    const campaign = await findCampaign({
      organizationId: c.var.organizationId,
      kind: c.var.kind,
      id: c.req.valid("param").id,
    });

    if (!campaign) return c.json(notFound, 404);

    return c.json(validateResponse(campaign, campaignDetailSchema), 200);
  },
);

export const campaignsRouter = app;
