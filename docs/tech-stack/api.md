# API Tech Stack

The API is built using [Hono](https://hono.dev/), a small, fast, and web-standard compliant web framework. We specifically use `@hono/zod-openapi` to create typed endpoints that automatically generate OpenAPI documentation.

## Core Technologies

- **Framework**: `Hono` (v4.x)
- **Validation**: `Zod`
- **OpenAPI**: `@hono/zod-openapi`
- **Documentation UI**: `@scalar/hono-api-reference`

## Directory Structure

The API source code is located in `@src/api`:

- **`app.ts`**: The main entry point. Sets up the Hono app, global middleware (CORS, Logger), and mounts routers.
- **`routers/`**: Contains the route definitions.
  - `index.ts`: Aggregates all routers.
  - `campaigns.ts`: Endpoints for the Campaigns feature.
- **`schemas/`**: Zod schemas used for request validation and response typing.
  - `campaigns.ts`: Schemas for campaign requests/responses.
- **`middleware/`**: Custom middleware.
  - `scope.ts`: Validates that the authenticated user/token has the required scopes.

## Implementation Details

### Routing & Validation

Routes are defined using `createRoute` from `@hono/zod-openapi`. This ensures that:

1.  Requests are validated against Zod schemas.
2.  Responses are typed and documented.
3.  OpenAPI specifications are automatically generated.

### Authentication & Authorization

- **Authentication**: Handled via standard Bearer token middleware.
- **Authorization**: Granular access control is enforced using the `withRequiredScope` middleware. Each endpoint specifies the required resources and actions (e.g., `{ campaigns: ["read"] }`).

### Documentation

The API documentation is auto-generated from the route definitions and served via Scalar at the root API path (`/api`).
