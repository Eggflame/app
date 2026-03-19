import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import { validateResponse } from "@/api/utils/validate-response";
import {
  campaignResponseSchema,
  createCampaignBodySchema,
  singleCampaignResponseSchema,
  updateCampaignBodySchema,
} from "@/features/campaigns/api/schemas";
import {
  createCampaign,
  deleteCampaign,
  getCampaignById,
  getCampaignsByOrganization,
  updateCampaign,
} from "@/features/campaigns/db";
import { getCampaignsSchema } from "@/features/campaigns/schemas";

const app = new OpenAPIHono<AppContext>();

function toApiResponse(campaign: {
  brandId: string;
  creatorId?: string | null;
  brand?: object;
  creator?: object | null;
  [key: string]: unknown;
}) {
  const { brandId, creatorId, ...rest } = campaign;
  return {
    ...rest,
    brand: rest.brand ?? brandId,
    creator: rest.creator ?? creatorId ?? null,
  };
}

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all campaigns",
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

    return c.json(
      validateResponse(result.map(toApiResponse), campaignResponseSchema),
    );
  },
);

app.openapi(
  createRoute({
    method: "get",
    path: "/{id}",
    summary: "Retrieve a campaign",
    operationId: "getCampaign",
    description: "Retrieve a single campaign by its ID.",
    tags: ["Campaigns"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Campaign ID",
          param: { in: "path" },
        }),
      }),
      query: z.object({
        expand: z
          .array(z.enum(["brand", "creator", "deliverables"]))
          .optional(),
      }),
    },
    responses: {
      200: {
        description: "The requested campaign.",
        content: {
          "application/json": {
            schema: singleCampaignResponseSchema,
          },
        },
      },
      404: {
        description: "Campaign not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ campaigns: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");
    const { expand } = c.req.valid("query");

    const campaign = await getCampaignById(id, organizationId, { expand });

    if (!campaign) {
      return c.json({ error: "Campaign not found" }, 404);
    }

    return c.json(
      validateResponse(toApiResponse(campaign), singleCampaignResponseSchema),
      200,
    );
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/",
    summary: "Create a campaign",
    operationId: "createCampaign",
    description: "Create a new campaign for the organization.",
    tags: ["Campaigns"],
    request: {
      body: {
        content: {
          "application/json": {
            schema: createCampaignBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        description: "The created campaign.",
        content: {
          "application/json": {
            schema: singleCampaignResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ campaigns: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const body = c.req.valid("json");

    const campaign = await createCampaign(organizationId, {
      ...body,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      endDate: body.endDate ? new Date(body.endDate) : undefined,
    });

    return c.json(
      validateResponse(toApiResponse(campaign), singleCampaignResponseSchema),
      201,
    );
  },
);

app.openapi(
  createRoute({
    method: "patch",
    path: "/{id}",
    summary: "Update a campaign",
    operationId: "updateCampaign",
    description:
      "Update an existing campaign. Only provided fields are changed.",
    tags: ["Campaigns"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Campaign ID",
          param: { in: "path" },
        }),
      }),
      body: {
        content: {
          "application/json": {
            schema: updateCampaignBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: "The updated campaign.",
        content: {
          "application/json": {
            schema: singleCampaignResponseSchema,
          },
        },
      },
      404: {
        description: "Campaign not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ campaigns: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const campaign = await updateCampaign(id, organizationId, {
      ...body,
      startDate: body.startDate
        ? new Date(body.startDate)
        : body.startDate === null
          ? null
          : undefined,
      endDate: body.endDate
        ? new Date(body.endDate)
        : body.endDate === null
          ? null
          : undefined,
    });

    if (!campaign) {
      return c.json({ error: "Campaign not found" }, 404);
    }

    return c.json(
      validateResponse(toApiResponse(campaign), singleCampaignResponseSchema),
      200,
    );
  },
);

app.openapi(
  createRoute({
    method: "delete",
    path: "/{id}",
    summary: "Delete a campaign",
    operationId: "deleteCampaign",
    description: "Permanently delete a campaign.",
    tags: ["Campaigns"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Campaign ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The deleted campaign.",
        content: {
          "application/json": {
            schema: z.object({
              deleted: z.boolean(),
              id: z.string(),
            }),
          },
        },
      },
      404: {
        description: "Campaign not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ campaigns: ["all", "delete"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");

    const campaign = await deleteCampaign(id, organizationId);

    if (!campaign) {
      return c.json({ error: "Campaign not found" }, 404);
    }

    return c.json({ deleted: true, id: campaign.id }, 200);
  },
);

export const campaignsRouter = app;
