import { OpenAPIHono } from "@hono/zod-openapi";
import { campaignsRouter } from "@/features/campaigns/api/campaigns";
import { deliverablesRouter } from "@/features/campaigns/api/deliverables";
import { channelsRouter } from "@/features/channels/api/routes";
import type { AppContext } from "../app";
import { authMiddleware } from "../middleware/auth";

const routers = new OpenAPIHono<AppContext>();

routers.use(authMiddleware);

routers.route("/campaigns", campaignsRouter);
routers.route("/deliverables", deliverablesRouter);
routers.route("/channels", channelsRouter);

export { routers };
