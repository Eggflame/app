# REST API

The Eggflame application exposes a RESTful API for programmatic access to resources. This API is built using Hono and follows OpenAPI standards.

## Base URL

All API endpoints are prefixed with `/api`.

Local development: `http://localhost:3000/api`
Production: `https://app.eggflame.com/api`

## Authentication

The API uses Bearer Token authentication. You must include your API token in the `Authorization` header of each request.

```http
Authorization: Bearer <YOUR_API_TOKEN>
```

## Documentation

Interactive API documentation is available at `/api` (e.g., `http://localhost:3000/api`). This interface is powered by Scalar and allows you to explore and test endpoints directly.

## Completed Endpoints

### Campaigns

Manages influencer marketing campaigns.

#### List all campaigns

`GET /campaigns`

Retrieves a list of campaigns for the organization.

- **Query Parameters**: `page`, `limit`, `sort`, `order`
- **Scope Required**: `campaigns:read` or `campaigns:all`

#### Get a campaign

`GET /campaigns/{id}`

Retrieves a single campaign by its ID.

- **Path Parameters**: `id`
- **Query Parameters**: `expand` (optional array: `brand`, `creator`, `deliverables`)
- **Scope Required**: `campaigns:read` or `campaigns:all`

#### Create a campaign

`POST /campaigns`

Creates a new campaign.

- **Body**: JSON object with campaign details.
- **Scope Required**: `campaigns:write` or `campaigns:all`

#### Update a campaign

`PATCH /campaigns/{id}`

Updates an existing campaign.

- **Path Parameters**: `id`
- **Body**: JSON object with fields to update.
- **Scope Required**: `campaigns:write` or `campaigns:all`

#### Delete a campaign

`DELETE /campaigns/{id}`

Permanently deletes a campaign.

- **Path Parameters**: `id`
- **Scope Required**: `campaigns:delete` or `campaigns:all`

### Deliverables

Manages deliverables within campaigns.

#### List all deliverables

`GET /deliverables`

Retrieves a list of deliverables for the organization.

- **Query Parameters**: `cursor`, `pageSize`, `sort`, `order`, `expand` (optional array: `campaign`, `creator`, `channel`)
- **Scope Required**: `deliverables:read` or `deliverables:all`

#### Get a deliverable

`GET /deliverables/{id}`

Retrieves a single deliverable by its ID.

- **Path Parameters**: `id`
- **Query Parameters**: `expand` (optional array: `campaign`, `creator`, `channel`)
- **Scope Required**: `deliverables:read` or `deliverables:all`

#### Create a deliverable

`POST /deliverables`

Creates a new deliverable.

- **Body**: JSON object with `title` (required), `campaignId` (required), `description`, `status`, `dueDate`, `amount`, `channelId`.
- **Scope Required**: `deliverables:write` or `deliverables:all`

#### Update a deliverable

`PATCH /deliverables/{id}`

Updates an existing deliverable.

- **Path Parameters**: `id`
- **Body**: JSON object with fields to update.
- **Scope Required**: `deliverables:write` or `deliverables:all`

#### Delete a deliverable

`DELETE /deliverables/{id}`

Permanently deletes a deliverable.

- **Path Parameters**: `id`
- **Scope Required**: `deliverables:delete` or `deliverables:all`

### Channels

Manages social media channels for organizations.

#### List all channels

`GET /channels`

Retrieves a list of channels for the organization.

- **Query Parameters**: `cursor`, `pageSize`, `sort`, `order`
- **Scope Required**: `channels:read` or `channels:all`

#### Get a channel

`GET /channels/{id}`

Retrieves a single channel by its ID.

- **Path Parameters**: `id`
- **Scope Required**: `channels:read` or `channels:all`

#### Create a channel

`POST /channels`

Creates a new channel.

- **Body**: JSON object with `platform` (required), `handle` (required), `url`.
- **Scope Required**: `channels:write` or `channels:all`

#### Update a channel

`PATCH /channels/{id}`

Updates an existing channel.

- **Path Parameters**: `id`
- **Body**: JSON object with fields to update.
- **Scope Required**: `channels:write` or `channels:all`

#### Delete a channel

`DELETE /channels/{id}`

Permanently deletes a channel.

- **Path Parameters**: `id`
- **Scope Required**: `channels:delete` or `channels:all`
