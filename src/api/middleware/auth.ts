import { createMiddleware } from "hono/factory";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import type { AppContext } from "../app";

export const authMiddleware = createMiddleware<AppContext>(async (c, next) => {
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

    const members = await db.member.findMany({
      where: {
        userId: result.key.referenceId,
      },
      include: {
        organization: true,
      },
    });

    if (members.length === 0) {
      return c.json({ message: "Invalid API Key", ok: false }, 401);
    }

    c.set("organizationId", members[0].organizationId);
    c.set("scopes", result.key.permissions);
  } catch (error: unknown) {
    logger.error(error);
    return c.json({ message: "Internal Server Error", ok: false }, 500);
  }

  await next();
});
