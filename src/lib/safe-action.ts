import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  createSafeActionClient,
  DEFAULT_SERVER_ERROR_MESSAGE,
} from "next-safe-action";
import { getBrandForMember } from "@/features/brand-app/db";
import { getCreatorForMember } from "@/features/creator-app/db";
import { getPlatformByOrganizationId } from "@/features/platform/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

export class ActionError extends Error {}

export const actionClient = createSafeActionClient({
  handleServerError(e) {
    if (e instanceof ActionError) {
      logger.warn({ err: e }, "Action returned ActionError");
      return e.message;
    }

    logger.error({ err: e }, "Unhandled server action error");
    return DEFAULT_SERVER_ERROR_MESSAGE;
  },
});

export const sessionActionClient = actionClient.use(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    throw new ActionError("Unauthorized");
  }
  return next({ ctx: { user: session.user, session: session.session } });
});

export const adminActionClient = sessionActionClient
  .use(async ({ next, ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new ActionError("Unauthorized");
    }

    const platform = ctx.session.activeOrganizationId
      ? await getPlatformByOrganizationId(ctx.session.activeOrganizationId)
      : null;

    return next({ ctx: { platform } });
  })
  .use(async ({ next }) => {
    const result = await next();
    if (result.success || result.navigationKind === "redirect") {
      revalidatePath("/admin", "layout");
    }
    return result;
  });

export const creatorContextClient = sessionActionClient.use(
  async ({ next, ctx }) => {
    if (ctx.user.role === "admin") {
      throw new ActionError("Unauthorized");
    }

    const found = await getCreatorForMember(
      ctx.user.id,
      ctx.session.activeOrganizationId,
    );
    if (!found) {
      throw new ActionError("Unauthorized");
    }

    const { organization, ...creator } = found;
    return next({ ctx: { creator, organization } });
  },
);

export const creatorActionClient = creatorContextClient.use(
  async ({ next }) => {
    const result = await next();
    if (result.success) {
      revalidatePath("/creator", "layout");
    }
    return result;
  },
);

export const brandActionClient = sessionActionClient
  .use(async ({ next, ctx }) => {
    if (ctx.user.role === "admin") {
      throw new ActionError("Unauthorized");
    }

    const found = await getBrandForMember(
      ctx.user.id,
      ctx.session.activeOrganizationId,
    );
    if (!found) {
      throw new ActionError("Unauthorized");
    }

    const { organization, ...brand } = found;
    return next({
      ctx: {
        brand: {
          ...brand,
          name: organization.name,
        },
        organization,
      },
    });
  })
  .use(async ({ next }) => {
    const result = await next();
    if (result.success) {
      revalidatePath("/brand", "layout");
    }
    return result;
  });

type OrganizationKind = "brand" | "creator";

export const organizationActionClient = sessionActionClient
  .use(async ({ next, ctx }) => {
    if (ctx.user.role === "admin") {
      throw new ActionError("Unauthorized");
    }

    const [brand, creator] = await Promise.all([
      getBrandForMember(ctx.user.id, ctx.session.activeOrganizationId),
      getCreatorForMember(ctx.user.id, ctx.session.activeOrganizationId),
    ]);

    let resolved: {
      organization: { id: string; name: string };
      kind: OrganizationKind;
    } | null = null;

    if (brand) {
      resolved = {
        organization: brand.organization,
        kind: "brand",
      };
    } else if (creator) {
      resolved = {
        organization: {
          id: creator.organization.id,
          name: creator.organization.name,
        },
        kind: "creator",
      };
    }

    if (!resolved) {
      throw new ActionError("Unauthorized");
    }

    return next({ ctx: resolved });
  })
  .use(async ({ next, ctx }) => {
    const result = await next();
    if (result.success) {
      revalidatePath(ctx.kind === "brand" ? "/brand" : "/creator", "layout");
    }
    return result;
  });
