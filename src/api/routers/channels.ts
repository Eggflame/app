import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { ZodSchema } from "zod";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import {
  channelResponseSchema,
  createChannelBodySchema,
  singleChannelResponseSchema,
  updateChannelBodySchema,
} from "@/api/schemas/channels";
import {
  createChannel,
  deleteChannel,
  getChannelById,
  getChannelsByOrganization,
  updateChannel,
} from "@/db/channels";
import { logger } from "@/lib/logger";
import { getChannelsSchema } from "@/schemas/channels";

const app = new OpenAPIHono<AppContext>();

// ─── List channels ───────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all channels",
    operationId: "listChannels",
    description: "Retrieve a list of channels for the organization.",
    tags: ["Channels"],
    request: {
      query: getChannelsSchema,
    },
    responses: {
      200: {
        description: "Retrieve a list of channels for the organization.",
        content: {
          "application/json": {
            schema: channelResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ channels: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");

    const { pageSize, cursor, order, ...filter } = c.req.valid("query");

    const result = await getChannelsByOrganization(organizationId, {
      pageSize,
      cursor,
      order,
      ...filter,
    });

    return c.json(validateResponse(result, channelResponseSchema));
  },
);

// ─── Get channel by ID ──────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "get",
    path: "/{id}",
    summary: "Retrieve a channel",
    operationId: "getChannel",
    description: "Retrieve a single channel by its ID.",
    tags: ["Channels"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Channel ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The requested channel.",
        content: {
          "application/json": {
            schema: singleChannelResponseSchema,
          },
        },
      },
      404: {
        description: "Channel not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ channels: ["all", "read"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");

    const channel = await getChannelById(id, organizationId);

    if (!channel) {
      return c.json({ error: "Channel not found" }, 404);
    }

    return c.json(validateResponse(channel, singleChannelResponseSchema), 200);
  },
);

// ─── Create channel ──────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "post",
    path: "/",
    summary: "Create a channel",
    operationId: "createChannel",
    description: "Create a new channel for the organization.",
    tags: ["Channels"],
    request: {
      body: {
        content: {
          "application/json": {
            schema: createChannelBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        description: "The created channel.",
        content: {
          "application/json": {
            schema: singleChannelResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ channels: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const body = c.req.valid("json");

    const channel = await createChannel(organizationId, body);

    return c.json(validateResponse(channel, singleChannelResponseSchema), 201);
  },
);

// ─── Update channel ──────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "patch",
    path: "/{id}",
    summary: "Update a channel",
    operationId: "updateChannel",
    description:
      "Update an existing channel. Only provided fields are changed.",
    tags: ["Channels"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Channel ID",
          param: { in: "path" },
        }),
      }),
      body: {
        content: {
          "application/json": {
            schema: updateChannelBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: "The updated channel.",
        content: {
          "application/json": {
            schema: singleChannelResponseSchema,
          },
        },
      },
      404: {
        description: "Channel not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ channels: ["all", "write"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const channel = await updateChannel(id, organizationId, body);

    if (!channel) {
      return c.json({ error: "Channel not found" }, 404);
    }

    return c.json(validateResponse(channel, singleChannelResponseSchema), 200);
  },
);

// ─── Delete channel ──────────────────────────────────────────────────────────

app.openapi(
  createRoute({
    method: "delete",
    path: "/{id}",
    summary: "Delete a channel",
    operationId: "deleteChannel",
    description: "Permanently delete a channel.",
    tags: ["Channels"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "Channel ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The deleted channel.",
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
        description: "Channel not found.",
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ channels: ["all", "delete"] })],
  }),
  async (c) => {
    const organizationId = c.get("organizationId");
    const { id } = c.req.valid("param");

    const channel = await deleteChannel(id, organizationId);

    if (!channel) {
      return c.json({ error: "Channel not found" }, 404);
    }

    return c.json({ deleted: true, id: channel.id }, 200);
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

export const channelsRouter = app;
