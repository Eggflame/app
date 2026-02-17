import { auth } from "@/lib/auth";
import { createMiddleware } from "hono/factory";
import type { AppBindings } from "../app";

export const authMiddleware = createMiddleware<AppBindings>(async (c, next) => {
  const authHeader = c.req.header("Authorization");

  if (!authHeader) {
    return c.json({ message: "Unauthorized", ok: false }, 401);
  }

  try {
    const result = await auth.api.verifyApiKey({
      body: {
        key: authHeader.replace("Bearer ", ""),
      },
    });

    if (!result.valid || !result.key) {
      return c.json({ message: "Invalid API Key", ok: false }, 401);
    }

    const user = await auth.api.getUser({
      query: {
        id: result.key.id,
      },
    });

    if (!user) {
      return c.json({ message: "Invalid API Key", ok: false }, 401);
    }

    c.set("user", user);
  } catch (error) {
    return c.json({ message: "Invalid API Key", ok: false }, 401);
  }

  await next();
});
