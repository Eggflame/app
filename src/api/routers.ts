import { OpenAPIHono } from "@hono/zod-openapi";
import type { AppContext } from "@/api/app";
import { authMiddleware } from "@/api/middleware/auth";
import { campaignsRouter } from "@/api/routes/campaigns";
import { channelsRouter } from "@/api/routes/channels";
import { deliverablesRouter } from "@/api/routes/deliverables";
import { organizationsRouter } from "@/api/routes/organizations";
import { usersRouter } from "@/api/routes/users";

const routers = new OpenAPIHono<AppContext>();

routers.use(authMiddleware);

routers.route("/campaigns", campaignsRouter);
routers.route("/deliverables", deliverablesRouter);
routers.route("/channels", channelsRouter);
routers.route("/organizations", organizationsRouter);
routers.route("/users", usersRouter);

export { routers };
