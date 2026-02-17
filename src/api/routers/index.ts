import { OpenAPIHono } from "@hono/zod-openapi";
import type { AppContext } from "../app";
import { authMiddleware } from "../middleware/auth";
import { campaignsRouter } from "./campaigns";

const routers = new OpenAPIHono<AppContext>();

routers.use(authMiddleware);

routers.route("/campaigns", campaignsRouter);

export { routers };
