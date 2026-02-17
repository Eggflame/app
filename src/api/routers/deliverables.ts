import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { ZodSchema } from "zod";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import {
  createDeliverableBodySchema,
  deliverableResponseSchema,
  singleDeliverableResponseSchema,
  updateDeliverableBodySchema,
} from "@/api/schemas/deliverables";
import {
  createDeliverable,
  deleteDeliverable,
  getDeliverableById,
  getDeliverablesByOrganization,
  updateDeliverable,
} from "@/db/deliverables";
import { logger } from "@/lib/logger";
import { getDeliverablesSchema } from "@/schemas/deliverables";

const app = new OpenAPIHono<AppContext>();

// ─── List deliverables ───────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all deliverables",
    operationId: "listDeliverables",
    description: "Retrieve a list of deliverables for the organization.",
    tags: ["Deliverables"],
    request: {
      query: getDeliverablesSchema,
    },
    responses: {
      200: {
        description: "Retrieve a list of deliverables for the organization.",
        content: {
          "application/json": {
            schema: deliverableResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ deliverables: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");

    const { pageSize, cursor, order, ...filter } = c.req.valid("query");

    const result = await getDeliverablesByOrganization(organizationId, {
      pageSize,
      cursor,
      order,
      ...filter,
    });

    return c.json(validateResponse(result, deliverableResponseSchema));
  },
);

// ─── Get deliverable by ID ───────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/{id}",
    summary: "Retrieve a deliverable",
    operationId: "getDeliverable",
    description: "Retrieve a single deliverable by its ID.",
    tags: ["Deliverables"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Deliverable ID",
          param: { in: "path" },
        }),
      }),
      query: z.object({
        expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
      }),
    },
    responses: {
      200: {
        description: "The requested deliverable.",
        content: {
          "application/json": {
            schema: singleDeliverableResponseSchema,
          },
        },
      },
      404: {
        description: "Deliverable not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ deliverables: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");
    const { expand } = c.req.valid("query");

    const deliverable = await getDeliverableById(id, organizationId, {
      expand,
    });

    if (!deliverable) {
      return c.json({ error: "Deliverable not found" }, 404);
    }

    return c.json(
      validateResponse(deliverable, singleDeliverableResponseSchema),
      200,
    );
  },
);

// ─── Create deliverable ──────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "post",
    path: "/",
    summary: "Create a deliverable",
    operationId: "createDeliverable",
    description: "Create a new deliverable for the organization.",
    tags: ["Deliverables"],
    request: {
      body: {
        content: {
          "application/json": {
            schema: createDeliverableBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        description: "The created deliverable.",
        content: {
          "application/json": {
            schema: singleDeliverableResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ deliverables: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const body = c.req.valid("json");

    const deliverable = await createDeliverable(organizationId, {
      ...body,
      dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
    });

    return c.json(
      validateResponse(deliverable, singleDeliverableResponseSchema),
      201,
    );
  },
);

// ─── Update deliverable ──────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "patch",
    path: "/{id}",
    summary: "Update a deliverable",
    operationId: "updateDeliverable",
    description:
      "Update an existing deliverable. Only provided fields are changed.",
    tags: ["Deliverables"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Deliverable ID",
          param: { in: "path" },
        }),
      }),
      body: {
        content: {
          "application/json": {
            schema: updateDeliverableBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: "The updated deliverable.",
        content: {
          "application/json": {
            schema: singleDeliverableResponseSchema,
          },
        },
      },
      404: {
        description: "Deliverable not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ deliverables: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const deliverable = await updateDeliverable(id, organizationId, {
      ...body,
      dueDate: body.dueDate
        ? new Date(body.dueDate)
        : body.dueDate === null
          ? null
          : undefined,
    });

    if (!deliverable) {
      return c.json({ error: "Deliverable not found" }, 404);
    }

    return c.json(
      validateResponse(deliverable, singleDeliverableResponseSchema),
      200,
    );
  },
);

// ─── Delete deliverable ──────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "delete",
    path: "/{id}",
    summary: "Delete a deliverable",
    operationId: "deleteDeliverable",
    description: "Permanently delete a deliverable.",
    tags: ["Deliverables"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Deliverable ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The deleted deliverable.",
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
        description: "Deliverable not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ deliverables: ["all", "delete"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");

    const deliverable = await deleteDeliverable(id, organizationId);

    if (!deliverable) {
      return c.json({ error: "Deliverable not found" }, 404);
    }

    return c.json({ deleted: true, id: deliverable.id }, 200);
  },
);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const validateResponse = <T>(data: unknown, schema: ZodSchema<T>): T => {
  const result = schema.safeParse(data);

  if (!result.success) {
    const cause = result.error.flatten();

    logger.error(`Response validation failed: ${JSON.stringify(cause)}`);

    throw new Error(`Response validation failed: ${JSON.stringify(cause)}`);
  }

  return result.data;
};

export const deliverablesRouter = app;
