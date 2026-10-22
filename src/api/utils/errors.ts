import { z } from "@hono/zod-openapi";

export const errorSchema = z
  .object({ ok: z.literal(false), message: z.string() })
  .openapi("Error", { example: { ok: false, message: "Invalid API key" } });

export const validationErrorSchema = errorSchema
  .extend({
    details: z.object({
      formErrors: z.array(z.string()),
      fieldErrors: z.record(z.string(), z.array(z.string())),
    }),
  })
  .openapi("ValidationError", {
    example: {
      ok: false,
      message: "Validation failed",
      details: {
        formErrors: [],
        fieldErrors: { pageSize: ["Too big: expected number to be <=100"] },
      },
    },
  });

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: errorSchema } },
});

export const apiKeyErrorResponses = {
  401: errorResponse("The API key is missing, invalid or revoked."),
  429: errorResponse(
    "The API key made too many requests. Each key may make 1,000 requests per hour.",
  ),
};

export const validationErrorResponse = {
  422: {
    description: "A query parameter is invalid.",
    content: { "application/json": { schema: validationErrorSchema } },
  },
};

export const notFoundErrorSchema = errorSchema
  .extend({ message: z.literal("Not found") })
  .openapi("NotFoundError", { example: { ok: false, message: "Not found" } });

export const notFound = { ok: false as const, message: "Not found" as const };

export const notFoundResponse = {
  404: {
    description:
      "The record does not exist, is a draft, or belongs to another organization.",
    content: { "application/json": { schema: notFoundErrorSchema } },
  },
};
