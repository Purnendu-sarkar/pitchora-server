import { TurfStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import {
  serializeManyTurfs,
  type PaginationMeta,
} from "../turf/turf.service.js";
import { TURF_INCLUDE, type SerializedTurf } from "../turf/turf.serializer.js";
import type { ListWishlistQuery } from "./wishlist.schema.js";

export interface PaginatedWishlistResult {
  turfs: SerializedTurf[];
  meta: PaginationMeta;
}

export async function listWishlist(
  userId: string,
  query: ListWishlistQuery,
): Promise<PaginatedWishlistResult> {
  const { page, limit } = query;
  const skip = (page - 1) * limit;
  const where = {
    userId,
    turf: { status: TurfStatus.APPROVED },
  };

  const [rows, total] = await Promise.all([
    prisma.wishlist.findMany({
      where,
      include: {
        turf: {
          include: TURF_INCLUDE,
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.wishlist.count({ where }),
  ]);

  const turfs = await serializeManyTurfs(rows.map((row) => row.turf));

  return {
    turfs,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getWishlistIds(
  userId: string,
): Promise<{ turfIds: string[] }> {
  const rows = await prisma.wishlist.findMany({
    where: {
      userId,
      turf: { status: TurfStatus.APPROVED },
    },
    select: { turfId: true },
    orderBy: { createdAt: "desc" },
  });

  return { turfIds: rows.map((row) => row.turfId) };
}

export async function addToWishlist(
  userId: string,
  turfId: string,
): Promise<{ turfId: string; wishlisted: boolean }> {
  const turf = await prisma.turf.findUnique({
    where: { id: turfId },
    select: { id: true, status: true },
  });

  if (!turf || turf.status !== TurfStatus.APPROVED) {
    throw new ApiError(404, "Turf not found");
  }

  await prisma.wishlist.upsert({
    where: {
      userId_turfId: {
        userId,
        turfId,
      },
    },
    update: {},
    create: {
      userId,
      turfId,
    },
  });

  return { turfId, wishlisted: true };
}

export async function removeFromWishlist(
  userId: string,
  turfId: string,
): Promise<{ turfId: string; wishlisted: boolean }> {
  await prisma.wishlist.deleteMany({
    where: { userId, turfId },
  });

  return { turfId, wishlisted: false };
}
