import { createMiddleware } from "hono/factory";
import type { AppContext } from "@/api/app";
import { findOrganizationKind } from "@/api/db";
import { auth } from "@/lib/auth";

const bearerToken = (header: string | undefined) =>
  header?.match(/^Bearer\s+(\S+)$/i)?.[1];

export const apiKeyAuth = createMiddleware<AppContext>(async (c, next) => {
  const key = bearerToken(c.req.header("authorization"));

  if (!key) {
    return c.json({ ok: false, message: "Missing API key" }, 401);
  }

  const result = await auth.api.verifyApiKey({ body: { key } });

  if (result.error?.code === "RATE_LIMITED") {
    return c.json({ ok: false, message: "Too many requests" }, 429);
  }

  const organizationId = result.valid ? result.key?.referenceId : undefined;
  const kind = organizationId
    ? await findOrganizationKind(organizationId)
    : null;

  if (!organizationId || !kind) {
    return c.json({ ok: false, message: "Invalid API key" }, 401);
  }

  c.set("organizationId", organizationId);
  c.set("kind", kind);
  await next();
});
