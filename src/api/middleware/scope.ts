import type { MiddlewareHandler } from "hono";

export const SCOPES = [
  {
    campaigns: ["all", "read"],
  },
] as const;

export type Scope = (typeof SCOPES)[number];

export const withRequiredScope = (
  ...requiredScopes: Scope[]
): MiddlewareHandler => {
  return async (c, next) => {
    const scopes = c.get("scopes") as Scope[] | undefined;

    if (!scopes) {
      return c.json(
        {
          error: "Unauthorized",
          description:
            "No scopes found for the current user. Authentication is required.",
        },
        401,
      );
    }

    // Check if user has at least one of the required scopes
    const hasRequiredScope = requiredScopes.some((requiredScope) =>
      Object.values(scopes).includes(requiredScope),
    );

    if (!hasRequiredScope) {
      return c.json(
        {
          error: "Forbidden",
          description: "Insufficient permissions.",
        },
        403,
      );
    }

    await next();
  };
};
