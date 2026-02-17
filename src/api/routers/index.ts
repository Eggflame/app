import { OpenAPIHono } from "@hono/zod-openapi";
import type { AppContext } from "../app";
import { campaignsRouter } from "./campaigns";

const routers = new OpenAPIHono<AppContext>();

routers.route("/campaigns", campaignsRouter);

export { routers };
