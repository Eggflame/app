import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { withRequiredScope } from "@/api/middleware/scope";
import { validateResponse } from "@/api/utils/validate-response";
import {
  deleteUser,
  getUserById,
  getUsersPaginated,
  updateUser,
} from "@/features/auth/db";
import {
  createUserBodySchema,
  singleUserResponseSchema,
  updateUserBodySchema,
  userListResponseSchema,
} from "@/features/auth/schemas";
import { db } from "@/lib/prisma";

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List all users",
    operationId: "listUsers",
    description: "Retrieve a list of users.",
    tags: ["Users"],
    request: {
      query: z.object({
        cursor: z.string().nullable().optional(),
        pageSize: z.coerce.number().min(1).max(100).optional(),
        order: z.enum(["asc", "desc"]).nullable().optional(),
      }),
    },
    responses: {
      200: {
        description: "A list of users.",
        content: {
          "application/json": {
            schema: userListResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ users: ["all", "read"] })],
  }),
  async (c) => {
    const query = c.req.valid("query");

    const result = await getUsersPaginated({
      cursor: query.cursor,
      pageSize: query.pageSize,
      order: query.order,
    });

    return c.json(validateResponse(result, userListResponseSchema));
  },
);

app.openapi(
  createRoute({
    method: "get",
    path: "/{id}",
    summary: "Retrieve a user",
    operationId: "getUser",
    description: "Retrieve a single user by their ID.",
    tags: ["Users"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "User ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The requested user.",
        content: {
          "application/json": {
            schema: singleUserResponseSchema,
          },
        },
      },
      404: {
        description: "User not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ users: ["all", "read"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const user = await getUserById(id);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    return c.json(validateResponse(user, singleUserResponseSchema), 200);
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/",
    summary: "Create a user",
    operationId: "createUser",
    description: "Create a new user.",
    tags: ["Users"],
    request: {
      body: {
        content: {
          "application/json": {
            schema: createUserBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        description: "The created user.",
        content: {
          "application/json": {
            schema: singleUserResponseSchema,
          },
        },
      },
    },
    middleware: [withRequiredScope({ users: ["all", "write"] })],
  }),
  async (c) => {
    const body = c.req.valid("json");

    const user = await db.user.create({
      data: {
        name: body.name,
        email: body.email,
        role: body.role ?? "user",
        emailVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    return c.json(validateResponse(user, singleUserResponseSchema), 201);
  },
);

app.openapi(
  createRoute({
    method: "patch",
    path: "/{id}",
    summary: "Update a user",
    operationId: "updateUser",
    description: "Update an existing user.",
    tags: ["Users"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "User ID",
          param: { in: "path" },
        }),
      }),
      body: {
        content: {
          "application/json": {
            schema: updateUserBodySchema,
          },
        },
        required: true,
      },
    },
    responses: {
      200: {
        description: "The updated user.",
        content: {
          "application/json": {
            schema: singleUserResponseSchema,
          },
        },
      },
      404: {
        description: "User not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ users: ["all", "write"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const existing = await getUserById(id);
    if (!existing) {
      return c.json({ error: "User not found" }, 404);
    }

    const user = await updateUser(id, body);

    return c.json(validateResponse(user, singleUserResponseSchema), 200);
  },
);

app.openapi(
  createRoute({
    method: "delete",
    path: "/{id}",
    summary: "Delete a user",
    operationId: "deleteUser",
    description: "Permanently delete a user.",
    tags: ["Users"],
    request: {
      params: z.object({
        id: z.string().openapi({
          description: "User ID",
          param: { in: "path" },
        }),
      }),
    },
    responses: {
      200: {
        description: "The deleted user.",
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
        description: "User not found.",
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
      },
    },
    middleware: [withRequiredScope({ users: ["all", "delete"] })],
  }),
  async (c) => {
    const { id } = c.req.valid("param");

    const existing = await getUserById(id);
    if (!existing) {
      return c.json({ error: "User not found" }, 404);
    }

    await deleteUser(id);
    return c.json({ deleted: true, id }, 200);
  },
);

export const usersRouter = app;
