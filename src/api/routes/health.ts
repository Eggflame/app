import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { validateResponse } from "@/api/utils/validate-response";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const healthResponseSchema = z.object({ status: z.literal("ok") });
const unhealthyResponseSchema = z.object({ status: z.literal("unavailable") });

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/health",
    summary: "Check API health",
    operationId: "getHealth",
    description:
      "Returns ok when the API is up and reaches its database. Needs no API key.",
    tags: ["Health"],
    security: [],
    responses: {
      200: {
        description: "The API is up and reaches its database.",
        content: {
          "application/json": {
            schema: healthResponseSchema,
          },
        },
      },
      503: {
        description: "The API cannot reach its database.",
        content: {
          "application/json": {
            schema: unhealthyResponseSchema,
          },
        },
      },
    },
  }),
  async (c) => {
    c.header("Cache-Control", "no-store");
    try {
      await db.$runCommandRaw({ ping: 1 });
    } catch (err) {
      logger.error({ err }, "Health check cannot reach the database");
      return c.json(
        validateResponse({ status: "unavailable" }, unhealthyResponseSchema),
        503,
      );
    }
    return c.json(
      validateResponse({ status: "ok" }, healthResponseSchema),
      200,
    );
  },
);

export const healthRouter = app;
