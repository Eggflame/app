import { OpenAPIHono, z } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { healthRouter } from "@/api/routes/health";
import { logger } from "@/lib/logger";

export type AppContext = {
  Variables: Record<string, never>;
};

const description =
  "Read-only API for brand and creator organizations. This is `v0`: the shape can change without notice until a stable `v1` ships. API keys come with the brand and creator portals; until then the endpoints and this reference are public.";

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

app.notFound((c) => c.json({ ok: false, message: "Not found" }, 404));

app.onError((err, c) => {
  logger.error({ err }, `[${c.req.method}] ${c.req.path} failed`);
  return c.json({ ok: false, message: "Internal server error" }, 500);
});

export { app };
