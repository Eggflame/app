import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { findDeliverable } from "@/api/db";
import { apiKeyAuth } from "@/api/middleware/api-key-auth";
import {
  apiKeyErrorResponses,
  notFound,
  notFoundResponse,
} from "@/api/utils/errors";
import { validateResponse } from "@/api/utils/validate-response";
import { ChannelPlatform, DeliverableStatus } from "@/generated/prisma/enums";

export const deliverableExample = {
  id: "6650f1c2a4b3c2d1e0f9a8c1",
  campaign: { id: "6650f1c2a4b3c2d1e0f9a8b7", name: "Spring launch" },
  creator: { id: "6650f1c2a4b3c2d1e0f9a8c5", name: "Jane Codes" },
  channel: {
    id: "6650f1c2a4b3c2d1e0f9a8c9",
    name: "@janecodes",
    platform: "youtube" as const,
  },
  brief: "Show the release in a 60 second segment.",
  status: "approved" as const,
  publishedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  trackedLinkUrl: "https://go.eggflame.com/b7k2m9xq",
  clicks: 1240,
};

export const deliverableSchema = z
  .object({
    id: z.string(),
    campaign: z.object({ id: z.string(), name: z.string() }),
    creator: z.object({ id: z.string(), name: z.string() }),
    channel: z
      .object({
        id: z.string(),
        name: z.string(),
        platform: z.enum(ChannelPlatform),
      })
      .nullable(),
    brief: z
      .string()
      .openapi({ description: "The deliverable brief as Markdown." }),
    status: z.enum(DeliverableStatus),
    publishedUrl: z.url().nullable(),
    trackedLinkUrl: z.url().nullable().openapi({
      description:
        "The tracked short link. It is null when the deliverable has no tracked link.",
    }),
    clicks: z.number().int().nullable().openapi({
      description:
        "Clicks on the tracked link after bot filtering. It is null when the deliverable has no tracked link.",
    }),
  })
  .openapi("Deliverable", { example: deliverableExample });

export const idParamSchema = z.object({
  id: z.string().openapi({
    param: { name: "id", in: "path" },
    example: "6650f1c2a4b3c2d1e0f9a8b7",
  }),
});

const app = new OpenAPIHono<AppContext>();

app.openapi(
  createRoute({
    method: "get",
    path: "/deliverables/{id}",
    summary: "Get a deliverable",
    operationId: "getDeliverable",
    description:
      "Returns one deliverable visible to the organization that owns the API key. A brand sees the deliverables on its campaigns. A creator sees only its own deliverables. Deliverables on draft campaigns are not found.",
    tags: ["Deliverables"],
    middleware: [apiKeyAuth],
    request: { params: idParamSchema },
    responses: {
      200: {
        description: "The deliverable.",
        content: { "application/json": { schema: deliverableSchema } },
      },
      ...apiKeyErrorResponses,
      ...notFoundResponse,
    },
  }),
  async (c) => {
    const deliverable = await findDeliverable({
      organizationId: c.var.organizationId,
      kind: c.var.kind,
      id: c.req.valid("param").id,
    });

    if (!deliverable) return c.json(notFound, 404);

    return c.json(validateResponse(deliverable, deliverableSchema), 200);
  },
);

export const deliverablesRouter = app;
