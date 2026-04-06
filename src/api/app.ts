import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { routers } from "@/api/routers";
import { logger } from "@/lib/logger";

// Define the Context structure
export type AppContext = {
  Variables: {
    organizationId: string;
    scopes?:
      | {
          [key: string]: string[];
        }
      | null
      | undefined;
  };
};

const app = new OpenAPIHono<AppContext>({
  strict: false,
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: result.error,
        },
        422,
      );
    }
  },
}).basePath("/api");

app.use(async (c, next) => {
  logger.info(`[${c.req.method}] ${c.req.path}`);
  await next();
});

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allowHeaders: [
      "Authorization",
      "Content-Type",
      "User-Agent",
      "accept-language",
      "x-user-locale",
      "x-user-timezone",
      "x-user-country",
      "x-force-primary",
    ],
    exposeHeaders: [
      "Content-Length",
      "Content-Type",
      "Cache-Control",
      "Cross-Origin-Resource-Policy",
    ],
    maxAge: 86400,
  }),
);

app.get("/favicon.ico", (c) => c.body(null, 204));
app.get("/robots.txt", (c) => c.body(null, 204));

app.get("/health", (c) => {
  return c.json({ status: "ok" }, 200);
});

app.doc("/openapi", {
  openapi: "3.1.0",
  info: {
    version: "0.0.1",
    title: "Eggflame API",
    description:
      "Eggflame is a marketing agency that organizes influencer marketing campaigns for brands in the AI, data, and software field.",
    contact: {
      name: "Eggflame Support",
      email: "[EMAIL_ADDRESS]",
      url: "https://eggflame.com",
    },
  },
  servers: [
    {
      url: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000",
      description: "Production API",
    },
  ],
  security: [{ token: [] }],
});

app.openAPIRegistry.registerComponent("securitySchemes", "token", {
  type: "http",
  scheme: "bearer",
  description: "Default authentication mechanism",
});

app.get(
  "/",
  Scalar({ url: "/api/openapi", pageTitle: "Eggflame API", theme: "saturn" }),
);

app.route("/", routers);

app.notFound((c: Context) => {
  return c.json({ message: "Not Found", ok: false }, 404);
});

app.onError((err: Error, c: Context) => {
  return c.json(
    {
      message: err.message,
      ok: false,
      stack: process.env.NODE_ENV === "production" ? undefined : err.stack,
    },
    500,
  );
});

export { app };
