import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";

export const listUsersSchema = z.object({
  query: z.object({
    search: z
      .string()
      .trim()
      .transform((value) => (value === "" ? undefined : value))
      .optional(),
    role: z.enum([Role.PLAYER, Role.TURF_OWNER, Role.ADMIN]).optional(),
    status: z.enum([UserStatus.ACTIVE, UserStatus.BLOCKED]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  }),
});

export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "User ID is required"),
  }),
});

export const updateUserRoleSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "User ID is required"),
  }),
  body: z.object({
    role: z.enum([Role.PLAYER, Role.TURF_OWNER, Role.ADMIN]),
  }),
});

export const updateUserStatusSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "User ID is required"),
  }),
  body: z.object({
    status: z.enum([UserStatus.ACTIVE, UserStatus.BLOCKED]),
  }),
});

export type ListUsersQuery = z.infer<typeof listUsersSchema>["query"];
export type UpdateUserRoleBody = z.infer<typeof updateUserRoleSchema>["body"];
export type UpdateUserStatusBody = z.infer<
  typeof updateUserStatusSchema
>["body"];
