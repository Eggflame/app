import { OpenAPIHono } from "@hono/zod-openapi";
import type { AppContext } from "../app";
import { authMiddleware } from "../middleware/auth";
import { campaignsRouter } from "./campaigns";
import { channelsRouter } from "./channels";
import { deliverablesRouter } from "./deliverables";

const routers = new OpenAPIHono<AppContext>();

routers.use(authMiddleware);

routers.route("/campaigns", campaignsRouter);
routers.route("/deliverables", deliverablesRouter);
routers.route("/channels", channelsRouter);

export { routers };
