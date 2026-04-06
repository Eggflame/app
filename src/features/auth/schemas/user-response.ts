import { z } from "@hono/zod-openapi";
import { ObjectId } from "bson";

export const userObjectSchema = z.object({
  id: z.string().openapi({
    description: "User ID",
    example: new ObjectId(),
  }),
  name: z.string().openapi({
    description: "User name",
    example: "John Doe",
  }),
  email: z.string().openapi({
    description: "User email",
    example: "john@example.com",
  }),
  role: z.string().nullable().openapi({
    description: "User role",
    example: "user",
  }),
  emailVerified: z.boolean().openapi({
    description: "Whether email is verified",
    example: true,
  }),
  banned: z.boolean().nullable().openapi({
    description: "Whether user is banned",
    example: false,
  }),
  createdAt: z.coerce.date().openapi({
    description: "User creation date",
    example: new Date(),
  }),
  updatedAt: z.coerce.date().openapi({
    description: "User last updated date",
    example: new Date(),
  }),
});

// Array response (list endpoint)
export const userListResponseSchema = z.array(userObjectSchema);

// Single user response
export const singleUserResponseSchema = userObjectSchema;

// Request body schemas for OpenAPI docs
export const createUserBodySchema = z
  .object({
    name: z.string().min(1).openapi({
      description: "User name",
      example: "John Doe",
    }),
    email: z.string().email().openapi({
      description: "User email",
      example: "john@example.com",
    }),
    role: z.enum(["user", "admin"]).optional().openapi({
      description: "User role",
      example: "user",
    }),
  })
  .openapi("CreateUserBody");

export const updateUserBodySchema = z
  .object({
    name: z.string().min(1).optional().openapi({
      description: "User name",
      example: "John Updated",
    }),
    role: z.enum(["user", "admin"]).optional().openapi({
      description: "User role",
      example: "admin",
    }),
    banned: z.boolean().optional().openapi({
      description: "Whether user is banned",
      example: false,
    }),
  })
  .openapi("UpdateUserBody");
