import { beforeEach } from "vitest";
import { type Actor, currentActor, resetActor } from "@/test/actor";

export class ActionError extends Error {}

type Schema = { parse: (input: unknown) => unknown };
type Handler = (args: { parsedInput: never; ctx: never }) => Promise<unknown>;
type Result = {
  data?: unknown;
  serverError?: string;
  validationErrors?: unknown;
};

const SERVER_VALIDATION_ERROR_DIGEST =
  "NEXT_SAFE_ACTION_SERVER_VALIDATION_ERROR;";

function serverValidationErrors(error: unknown): { value: unknown } | null {
  if (!(error instanceof Error) || !("digest" in error)) return null;
  const { digest } = error;
  if (
    typeof digest !== "string" ||
    !digest.startsWith(SERVER_VALIDATION_ERROR_DIGEST)
  ) {
    return null;
  }
  return {
    value: JSON.parse(digest.slice(SERVER_VALIDATION_ERROR_DIGEST.length)),
  };
}

function requireSession(actor: Actor) {
  if (!actor.signedIn) {
    throw new ActionError("Unauthorized");
  }
}

function requireAdmin(actor: Actor) {
  requireSession(actor);
  if (actor.user.role !== "admin") {
    throw new ActionError("Unauthorized");
  }
}

const passThrough: Schema = { parse: (input) => input };

function createClient(buildCtx: (actor: Actor) => unknown) {
  const action =
    (schema: Schema) =>
    (handler: Handler) =>
    async (input?: unknown): Promise<Result> => {
      let ctx: unknown;
      try {
        ctx = await buildCtx(currentActor());
      } catch (error) {
        if (error instanceof ActionError) {
          return { serverError: error.message };
        }
        throw error;
      }

      let parsedInput: unknown;
      try {
        parsedInput = schema.parse(input);
      } catch (error) {
        return { validationErrors: error };
      }

      try {
        return {
          data: await handler({
            parsedInput: parsedInput as never,
            ctx: ctx as never,
          }),
        };
      } catch (error) {
        if (error instanceof ActionError) {
          return { serverError: error.message };
        }
        const serverValidation = serverValidationErrors(error);
        if (serverValidation) {
          return { validationErrors: serverValidation.value };
        }
        throw error;
      }
    };

  return {
    inputSchema: (schema: Schema) => ({ action: action(schema) }),
    action: action(passThrough),
  };
}

export const actionClient = createClient(() => ({}));

export const sessionActionClient = createClient((actor) => {
  requireSession(actor);
  return { user: actor.user, session: actor.session };
});

export const adminActionClient = createClient((actor) => {
  requireAdmin(actor);
  return {
    user: actor.user,
    session: actor.session,
    platform: actor.platform,
  };
});

export const creatorContextClient = createClient(async (actor) => {
  requireSession(actor);
  if (actor.user.role === "admin") {
    throw new ActionError("Unauthorized");
  }
  const { getCreatorForMember } = await import("@/features/creator-app/db");
  const found = await getCreatorForMember(
    actor.user.id,
    actor.session.activeOrganizationId,
  );
  if (!found) {
    throw new ActionError("Unauthorized");
  }
  const { organization, ...creator } = found;
  return {
    user: actor.user,
    session: actor.session,
    creator,
    organization,
  };
});

export const creatorActionClient = creatorContextClient;

export const brandActionClient = createClient(async (actor) => {
  requireSession(actor);
  if (actor.user.role === "admin") {
    throw new ActionError("Unauthorized");
  }
  const { getBrandForMember } = await import("@/features/brand-app/db");
  const found = await getBrandForMember(
    actor.user.id,
    actor.session.activeOrganizationId,
  );
  if (!found) {
    throw new ActionError("Unauthorized");
  }
  const { organization, ...brand } = found;
  return {
    user: actor.user,
    session: actor.session,
    brand: {
      ...brand,
      name: organization.name,
    },
    organization,
  };
});

export const organizationActionClient = createClient(async (actor) => {
  requireSession(actor);
  if (actor.user.role === "admin") {
    throw new ActionError("Unauthorized");
  }
  const [{ getBrandForMember }, { getCreatorForMember }] = await Promise.all([
    import("@/features/brand-app/db"),
    import("@/features/creator-app/db"),
  ]);
  const [brand, creator] = await Promise.all([
    getBrandForMember(actor.user.id, actor.session.activeOrganizationId),
    getCreatorForMember(actor.user.id, actor.session.activeOrganizationId),
  ]);
  if (brand) {
    return {
      user: actor.user,
      session: actor.session,
      organization: brand.organization,
      kind: "brand" as const,
    };
  }
  if (creator) {
    return {
      user: actor.user,
      session: actor.session,
      organization: {
        id: creator.organization.id,
        name: creator.organization.name,
      },
      kind: "creator" as const,
    };
  }
  throw new ActionError("Unauthorized");
});

beforeEach(resetActor);
