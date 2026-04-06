import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import { validateResponse } from "@/api/utils/validate-response";
import {
  createOrganization,
  deleteOrganizationById,
  getOrganizationById,
  getOrganizationsPaginated,
  updateOrganization,
} from "@/features/organizations/db";
import {
  createOrganizationBodySchema,
  organizationListResponseSchema,
  singleOrganizationResponseSchema,
  updateOrganizationBodySchema,
} from "@/features/organizations/schemas";

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all organizations",
    operationId: "listOrganizations",
    description: "Retrieve a list of organizations.",
    tags: ["Organizations"],
    request: {
      query: z.object({
        cursor: z.string().nullable().optional(),
        pageSize: z.coerce.number().min(1).max(100).optional(),
        order: z.enum(["asc", "desc"]).nullable().optional(),
        type: z.enum(["brand", "creator"]).optional(),
      }),
    },
    responses: {
      200: {
        description: "A list of organizations.",
        content: {
          "application/json": {
            schema: organizationListResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ organizations: ["all", "read"] })],
  }),
  async (c) => {
    const query = c.req.valid("query");

    const result = await getOrganizationsPaginated({
      cursor: query.cursor,
      pageSize: query.pageSize,
      order: query.order,
      type: query.type,
    });

    return c.json(validateResponse(result, organizationListResponseSchema));
  },
);

app.openapi(
  createRoute({
    method: "get",
    path: "/{id}",
    summary: "Retrieve an organization",
    operationId: "getOrganization",
    description: "Retrieve a single organization by its ID.",
    tags: ["Organizations"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Organization ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The requested organization.",
        content: {
          "application/json": {
            schema: singleOrganizationResponseSchema,
          },
        },
      },
      404: {
        description: "Organization not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ organizations: ["all", "read"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const organization = await getOrganizationById(id);

    if (!organization) {
      return c.json({ error: "Organization not found" }, 404);
    }

    return c.json(
      validateResponse(organization, singleOrganizationResponseSchema),
      200,
    );
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/",
    summary: "Create an organization",
    operationId: "createOrganization",
    description: "Create a new organization.",
    tags: ["Organizations"],
    request: {
      body: {
        content: {
          "application/json": {
            schema: createOrganizationBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        description: "The created organization.",
        content: {
          "application/json": {
            schema: singleOrganizationResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ organizations: ["all", "write"] })],
  }),
  async (c) => {
    const body = c.req.valid("json");
    const organization = await createOrganization(body);

    return c.json(
      validateResponse(organization, singleOrganizationResponseSchema),
      201,
    );
  },
);

app.openapi(
  createRoute({
    method: "patch",
    path: "/{id}",
    summary: "Update an organization",
    operationId: "updateOrganization",
    description: "Update an existing organization.",
    tags: ["Organizations"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Organization ID",
          param: { in: "path" },
        }),
      }),
      body: {
        content: {
          "application/json": {
            schema: updateOrganizationBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: "The updated organization.",
        content: {
          "application/json": {
            schema: singleOrganizationResponseSchema,
          },
        },
      },
      404: {
        description: "Organization not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ organizations: ["all", "write"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const existing = await getOrganizationById(id);
    if (!existing) {
      return c.json({ error: "Organization not found" }, 404);
    }

    const organization = await updateOrganization(id, body);

    return c.json(
      validateResponse(organization, singleOrganizationResponseSchema),
      200,
    );
  },
);

app.openapi(
  createRoute({
    method: "delete",
    path: "/{id}",
    summary: "Delete an organization",
    operationId: "deleteOrganization",
    description: "Permanently delete an organization.",
    tags: ["Organizations"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Organization ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The deleted organization.",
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
        description: "Organization not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ organizations: ["all", "delete"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");

    const existing = await getOrganizationById(id);
    if (!existing) {
      return c.json({ error: "Organization not found" }, 404);
    }

    await deleteOrganizationById(id);
    return c.json({ deleted: true, id }, 200);
  },
);

export const organizationsRouter = app;
