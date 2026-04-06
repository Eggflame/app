import type { MiddlewareHandler } from "hono";

export const SCOPES = {
  campaigns: ["all", "read", "write", "delete"],
  deliverables: ["all", "read", "write", "delete"],
  channels: ["all", "read", "write", "delete"],
  organizations: ["all", "read", "write", "delete"],
  users: ["all", "read", "write", "delete"],
} as const;

export type Scope = {
  [K in keyof typeof SCOPES]?: (typeof SCOPES)[K][number][];
};

export const withRequiredScope = (requiredScopes: Scope): MiddlewareHandler => {
  return async (c, next) => {
    const scopes = c.get("scopes") as Record<string, string[]> | undefined;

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
    const hasRequiredScope = Object.entries(requiredScopes).every(
      ([resource, actions]) => {
        const userActions = scopes[resource];

        if (!userActions) {
          return false;
        }

        if (userActions.includes("all")) {
          return true;
        }

        // OR semantics: user needs any one of the listed actions
        return actions.some((action) => userActions.includes(action as string));
      },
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
