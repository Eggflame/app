import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { ZodSchema } from "zod";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import { campaignResponseSchema } from "@/api/schemas/campaigns";
import { getCampaignsByOrganization } from "@/db/campaigns";
import { logger } from "@/lib/logger";
import { getCampaignsSchema } from "@/schemas/campaigns";

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all campagins",
    operationId: "listCampaigns",
    description: "Retrieve a list of campaigns for the organization.",
    tags: ["Campaigns"],
    request: {
      query: getCampaignsSchema,
    },
    responses: {
      200: {
        description: "Retrieve a list of campaigns for the organization.",
        content: {
          "application/json": {
            schema: campaignResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ campaigns: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");

    const { pageSize, cursor, order, ...filter } = c.req.valid("query");

    const result = await getCampaignsByOrganization(organizationId, {
      pageSize,
      cursor,
      order,
      ...filter,
    });

    return c.json(validateResponse(result, campaignResponseSchema));
  },
);

const validateResponse = <T>(data: unknown, schema: ZodSchema<T>): T => {
  const result = schema.safeParse(data);

  if (!result.success) {
    const cause = result.error.flatten();

    logger.error(`Response validation failed: ${JSON.stringify(cause)}`);

    throw new Error(`Response validation failed: ${JSON.stringify(cause)}`);
  }

  return result.data;
};

export const campaignsRouter = app;
