import { OpenAPIHono } from "@hono/zod-openapi";
import { type UserWithRole } from "better-auth/plugins";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

// Define the Context structure
export type AppBindings = {
  Variables: {
    user: UserWithRole;
    permissions: Record<string, string[]>;
  };
};

export function createRouter() {
  return new OpenAPIHono<AppBindings>({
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
  });
}

export function createApp() {
  const app = createRouter();

  // Global Middlewares
  app.use(logger());
  app.use(cors());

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

  return app;
}
