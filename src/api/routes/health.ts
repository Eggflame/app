import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { validateResponse } from "@/api/utils/validate-response";

const healthResponseSchema = z.object({ status: z.literal("ok") });

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/health",
    summary: "Check API health",
    operationId: "getHealth",
    description: "Returns ok when the API is up. Needs no API key.",
    tags: ["Health"],
    security: [],
    responses: {
      200: {
        description: "The API is up.",
        content: {
          "application/json": {
            schema: healthResponseSchema,
          },
        },
      },
    },
  }),
  (c) => c.json(validateResponse({ status: "ok" }, healthResponseSchema), 200),
);

export const healthRouter = app;
