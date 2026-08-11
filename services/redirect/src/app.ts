import { Hono } from "hono";
import { classifyRequest } from "./classify.ts";
import { EXPIRED_PAGE_HTML } from "./expired-page.ts";
import type { LinkLookup } from "./links.ts";

export const RESERVED_PATHS: ReadonlySet<string> = new Set([
  "health",
  "favicon.ico",
  "robots.txt",
]);

const ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

const NO_STORE = "no-store";

export function createApp(lookup: LinkLookup): Hono {
  const app = new Hono();

  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", NO_STORE);
  });

  app.notFound((c) => c.text("Not found", 404, { "Cache-Control": NO_STORE }));

  app.onError((error, c) => {
    console.log(
      `[redirect] ${c.req.path} failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
    return c.text("Unavailable", 503, { "Cache-Control": NO_STORE });
  });

  app.get("/health", (c) => c.text("ok"));
  app.get("/favicon.ico", (c) => c.body(null, 204));
  app.get("/robots.txt", (c) => c.text(ROBOTS_TXT));

  app.get("/:slug", async (c) => {
    const slug = c.req.param("slug");
    if (RESERVED_PATHS.has(slug)) return c.notFound();

    const reason = classifyRequest(c.req.method, c.req.raw.headers);
    const result = await lookup(slug, reason !== null);

    console.log(`[redirect] ${slug} ${result.outcome} (${reason ?? "human"})`);

    if (result.outcome === "miss") return c.notFound();
    if (result.outcome === "expired") return c.html(EXPIRED_PAGE_HTML, 410);

    return c.redirect(result.destinationUrl, 302);
  });

  return app;
}
