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

function isServerValidationError(
  error: unknown,
): error is Error & { validationErrors: unknown } {
  return error instanceof Error && "validationErrors" in error;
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

function createClient(buildCtx: (actor: Actor) => unknown) {
  return {
    inputSchema: (schema: Schema) => ({
      action:
        (handler: Handler) =>
        async (input: unknown): Promise<Result> => {
          let ctx: unknown;
          try {
            ctx = buildCtx(currentActor());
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
            if (isServerValidationError(error)) {
              return { validationErrors: error.validationErrors };
            }
            throw error;
          }
        },
    }),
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

beforeEach(resetActor);
