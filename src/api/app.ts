import { OpenAPIHono, z } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import type { OrganizationKind } from "@/api/db";
import { campaignsRouter } from "@/api/routes/campaigns";
import { deliverablesRouter } from "@/api/routes/deliverables";
import { healthRouter } from "@/api/routes/health";
import { invoicesRouter } from "@/api/routes/invoices";
import { payoutsRouter } from "@/api/routes/payouts";
import { logger } from "@/lib/logger";

export type AppContext = {
  Variables: {
    organizationId: string;
    kind: OrganizationKind;
  };
};

const description =
  "Read-only API for brand and creator organizations. This is `v0`: the shape can change without notice until a stable `v1` ships. Any member of a brand or creator organization creates and revokes API keys under Settings, in the API keys section of the Eggflame app. Send the key as `Authorization: Bearer <key>`.";

const app = new OpenAPIHono<AppContext>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(
        {
          ok: false,
          message: "Validation failed",
          details: z.flattenError(result.error),
        },
        422,
      );
    }
  },
}).basePath("/api/v0");

app.use(async (c, next) => {
  logger.info(`[${c.req.method}] ${c.req.path}`);
  await next();
});

app.doc("/openapi", {
  openapi: "3.1.0",
  info: {
    version: "0",
    title: "Eggflame API",
    description,
  },
  servers: [
    { url: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000" },
  ],
  security: [{ bearer: [] }],
});

app.openAPIRegistry.registerComponent("securitySchemes", "bearer", {
  type: "http",
  scheme: "bearer",
});

app.get("/", Scalar({ url: "/api/v0/openapi", pageTitle: "Eggflame API" }));

app.route("/", healthRouter);
app.route("/", campaignsRouter);
app.route("/", deliverablesRouter);
app.route("/", invoicesRouter);
app.route("/", payoutsRouter);

app.notFound((c) => c.json({ ok: false, message: "Not found" }, 404));

app.onError((err, c) => {
  logger.error({ err }, `[${c.req.method}] ${c.req.path} failed`);
  return c.json({ ok: false, message: "Internal server error" }, 500);
});

export { app };
