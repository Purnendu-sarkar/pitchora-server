import { Prisma, Role, UserStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import {
  SAFE_USER_SELECT,
  serializeUser,
  type SafeUser,
} from "../../utils/serialize-user.js";
import type { ListUsersQuery } from "./admin.schema.js";

export interface PaginatedUsersResult {
  users: SafeUser[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function listUsers(
  query: ListUsersQuery,
): Promise<PaginatedUsersResult> {
  const { search, role, status, page, limit } = query;

  const where: Prisma.UserWhereInput = {
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users: users.map(serializeUser),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function updateUserRole(
  targetUserId: string,
  nextRole: Role,
  actorUserId: string,
): Promise<SafeUser> {
  if (targetUserId === actorUserId) {
    throw new ApiError(400, "You cannot change your own role");
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true },
    });

    if (!target) {
      throw new ApiError(404, "User not found");
    }

    if (target.role === Role.ADMIN && nextRole !== Role.ADMIN) {
      const adminCount = await tx.user.count({
        where: { role: Role.ADMIN },
      });
      if (adminCount <= 1) {
        throw new ApiError(400, "Cannot demote the last remaining admin");
      }
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: { role: nextRole },
      select: SAFE_USER_SELECT,
    });

    return serializeUser(updated);
  });
}

export async function updateUserStatus(
  targetUserId: string,
  nextStatus: UserStatus,
  actorUserId: string,
): Promise<SafeUser> {
  if (targetUserId === actorUserId) {
    throw new ApiError(400, "You cannot block or change your own status");
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, status: true },
    });

    if (!target) {
      throw new ApiError(404, "User not found");
    }

    if (
      target.role === Role.ADMIN &&
      target.status === UserStatus.ACTIVE &&
      nextStatus === UserStatus.BLOCKED
    ) {
      const activeAdminCount = await tx.user.count({
        where: { role: Role.ADMIN, status: UserStatus.ACTIVE },
      });
      if (activeAdminCount <= 1) {
        throw new ApiError(
          400,
          "Cannot block the last remaining active admin",
        );
      }
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: { status: nextStatus },
      select: SAFE_USER_SELECT,
    });

    return serializeUser(updated);
  });
}
