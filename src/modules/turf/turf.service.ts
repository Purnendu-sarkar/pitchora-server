import {
  NotificationType,
  Prisma,
  Role,
  TurfStatus,
  UserStatus,
} from "@prisma/client";
import { isCloudinaryConfigured } from "../../config/env.js";
import {
  deleteCloudinaryAsset,
  uploadTurfImageBuffer,
  type UploadedImageResult,
} from "../../lib/cloudinary.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import type {
  AdminListTurfsQuery,
  CreateTurfInput,
  ListMyTurfsQuery,
  ListPublicTurfsQuery,
  ModerateTurfInput,
  UpdateTurfInput,
} from "./turf.schema.js";
import {
  serializeTurf,
  TURF_INCLUDE,
  type SerializedTurf,
  type TurfRatingStats,
  type TurfWithRelations,
} from "./turf.serializer.js";

const MAX_IMAGES_PER_TURF = 8;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedTurfsResult {
  turfs: SerializedTurf[];
  meta: PaginationMeta;
}

interface Actor {
  id: string;
  role: Role;
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "turf";
}

async function generateUniqueSlug(
  tx: Prisma.TransactionClient,
  name: string,
): Promise<string> {
  const base = slugifyName(name);
  const existing = await tx.turf.findMany({
    where: {
      OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }],
    },
    select: { slug: true },
  });

  if (existing.length === 0) {
    return base;
  }

  const taken = new Set(existing.map((item) => item.slug));
  if (!taken.has(base)) {
    return base;
  }

  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

async function getRatingsMap(
  turfIds: string[],
): Promise<Map<string, TurfRatingStats>> {
  const map = new Map<string, TurfRatingStats>();
  if (turfIds.length === 0) {
    return map;
  }

  const grouped = await prisma.review.groupBy({
    by: ["turfId"],
    where: { turfId: { in: turfIds } },
    _avg: { rating: true },
    _count: { _all: true },
  });

  for (const row of grouped) {
    const rawAvg = row._avg.rating;
    const count = row._count._all;
    map.set(row.turfId, {
      avgRating:
        count > 0 && rawAvg !== null ? Math.round(rawAvg * 10) / 10 : null,
      reviewCount: count,
    });
  }

  return map;
}

async function serializeManyTurfs(
  turfs: TurfWithRelations[],
): Promise<SerializedTurf[]> {
  const ratings = await getRatingsMap(turfs.map((t) => t.id));
  return turfs.map((turf) => serializeTurf(turf, ratings.get(turf.id)));
}

async function serializeOneTurf(
  turf: TurfWithRelations,
): Promise<SerializedTurf> {
  const ratings = await getRatingsMap([turf.id]);
  return serializeTurf(turf, ratings.get(turf.id));
}

async function notifyAllAdmins(
  tx: Prisma.TransactionClient,
  title: string,
  message: string,
  link: string,
): Promise<void> {
  const admins = await tx.user.findMany({
    where: { role: Role.ADMIN, status: UserStatus.ACTIVE },
    select: { id: true },
  });

  if (admins.length === 0) {
    return;
  }

  await tx.notification.createMany({
    data: admins.map((admin) => ({
      userId: admin.id,
      type: NotificationType.GENERAL,
      title,
      message,
      link,
    })),
  });
}

function buildPublicOrderBy(
  sort: ListPublicTurfsQuery["sort"],
): Prisma.TurfOrderByWithRelationInput {
  switch (sort) {
    case "price_asc":
      return { pricePerHour: "asc" };
    case "price_desc":
      return { pricePerHour: "desc" };
    case "name_asc":
      return { name: "asc" };
    case "newest":
    default:
      return { createdAt: "desc" };
  }
}

export async function listPublicTurfs(
  query: ListPublicTurfsQuery,
): Promise<PaginatedTurfsResult> {
  const { search, area, sportType, minPrice, maxPrice, sort, page, limit } =
    query;

  const where: Prisma.TurfWhereInput = {
    status: TurfStatus.APPROVED,
    ...(area ? { area } : {}),
    ...(sportType ? { sportType } : {}),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? {
          pricePerHour: {
            ...(minPrice !== undefined ? { gte: minPrice } : {}),
            ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { area: { contains: search, mode: "insensitive" } },
            { address: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.turf.findMany({
      where,
      include: TURF_INCLUDE,
      orderBy: buildPublicOrderBy(sort),
      skip,
      take: limit,
    }),
    prisma.turf.count({ where }),
  ]);

  const turfs = await serializeManyTurfs(rows);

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

export async function getPublicTurfBySlug(
  slug: string,
): Promise<SerializedTurf> {
  const turf = await prisma.turf.findFirst({
    where: { slug, status: TurfStatus.APPROVED },
    include: TURF_INCLUDE,
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  return serializeOneTurf(turf);
}

export async function listOwnerTurfs(
  ownerId: string,
  query: ListMyTurfsQuery,
): Promise<PaginatedTurfsResult> {
  const { status, page, limit } = query;
  const where: Prisma.TurfWhereInput = {
    ownerId,
    ...(status ? { status } : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.turf.findMany({
      where,
      include: TURF_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.turf.count({ where }),
  ]);

  const turfs = await serializeManyTurfs(rows);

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

export async function getOwnerTurfById(
  ownerId: string,
  turfId: string,
): Promise<SerializedTurf> {
  const turf = await prisma.turf.findFirst({
    where: { id: turfId, ownerId },
    include: TURF_INCLUDE,
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  return serializeOneTurf(turf);
}

export async function createTurf(
  ownerId: string,
  input: CreateTurfInput,
): Promise<SerializedTurf> {
  const created = await prisma.$transaction(async (tx) => {
    const slug = await generateUniqueSlug(tx, input.name);

    const turf = await tx.turf.create({
      data: {
        ownerId,
        name: input.name,
        slug,
        description: input.description,
        sportType: input.sportType,
        area: input.area,
        address: input.address,
        city: input.city ?? "Dhaka",
        pricePerHour: input.pricePerHour,
        openingHour: input.openingHour,
        closingHour: input.closingHour,
        amenities: input.amenities,
        status: TurfStatus.PENDING,
      },
      include: TURF_INCLUDE,
    });

    await notifyAllAdmins(
      tx,
      "New turf awaiting approval",
      `${turf.name} (${turf.area}) was submitted for review.`,
      "/dashboard/admin/turfs",
    );

    return turf;
  });

  return serializeOneTurf(created);
}

export async function updateTurf(
  ownerId: string,
  turfId: string,
  input: UpdateTurfInput,
): Promise<SerializedTurf> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.turf.findUnique({
      where: { id: turfId },
      select: {
        id: true,
        ownerId: true,
        name: true,
        status: true,
        openingHour: true,
        closingHour: true,
      },
    });

    if (!existing) {
      throw new ApiError(404, "Turf not found");
    }

    if (existing.ownerId !== ownerId) {
      throw new ApiError(403, "You do not have permission to update this turf");
    }

    if (existing.status === TurfStatus.SUSPENDED) {
      throw new ApiError(
        403,
        "Suspended turfs cannot be edited. Please contact an admin.",
      );
    }

    const nextOpeningHour = input.openingHour ?? existing.openingHour;
    const nextClosingHour = input.closingHour ?? existing.closingHour;
    if (nextClosingHour <= nextOpeningHour) {
      throw new ApiError(400, "Closing hour must be after opening hour");
    }

    const turf = await tx.turf.update({
      where: { id: turfId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.sportType !== undefined ? { sportType: input.sportType } : {}),
        ...(input.area !== undefined ? { area: input.area } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.pricePerHour !== undefined
          ? { pricePerHour: input.pricePerHour }
          : {}),
        ...(input.openingHour !== undefined
          ? { openingHour: input.openingHour }
          : {}),
        ...(input.closingHour !== undefined
          ? { closingHour: input.closingHour }
          : {}),
        ...(input.amenities !== undefined ? { amenities: input.amenities } : {}),
        status: TurfStatus.PENDING,
        rejectionReason: null,
      },
      include: TURF_INCLUDE,
    });

    if (existing.status === TurfStatus.APPROVED) {
      await notifyAllAdmins(
        tx,
        "Approved turf edited — re-approval required",
        `${turf.name} was updated by its owner and returned to pending review.`,
        "/dashboard/admin/turfs",
      );
    }

    return turf;
  });

  return serializeOneTurf(updated);
}

export async function deleteTurf(actor: Actor, turfId: string): Promise<void> {
  const existing = await prisma.turf.findUnique({
    where: { id: turfId },
    select: {
      id: true,
      ownerId: true,
      images: { select: { publicId: true } },
      _count: { select: { bookings: true } },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Turf not found");
  }

  if (existing.ownerId !== actor.id && actor.role !== Role.ADMIN) {
    throw new ApiError(403, "You do not have permission to delete this turf");
  }

  if (existing._count.bookings > 0) {
    throw new ApiError(
      409,
      "Cannot delete a turf with existing bookings. Ask an admin to suspend it instead.",
    );
  }

  if (isCloudinaryConfigured) {
    for (const image of existing.images) {
      if (!image.publicId) continue;
      try {
        await deleteCloudinaryAsset(image.publicId);
      } catch (error) {
        console.error(
          `Failed to delete Cloudinary asset ${image.publicId}:`,
          error,
        );
      }
    }
  }

  await prisma.turf.delete({ where: { id: turfId } });
}

export async function assertCanUploadTurfImages(
  actor: Actor,
  turfId: string,
): Promise<number> {
  const turf = await prisma.turf.findUnique({
    where: { id: turfId },
    select: {
      id: true,
      ownerId: true,
      _count: { select: { images: true } },
    },
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  if (turf.ownerId !== actor.id && actor.role !== Role.ADMIN) {
    throw new ApiError(
      403,
      "You do not have permission to upload images for this turf",
    );
  }

  if (!isCloudinaryConfigured) {
    throw new ApiError(503, "Image upload is not configured");
  }

  return turf._count.images;
}

export async function addTurfImages(
  actor: Actor,
  turfId: string,
  files: Express.Multer.File[],
): Promise<SerializedTurf> {
  const existingCount = await assertCanUploadTurfImages(actor, turfId);

  if (files.length === 0) {
    throw new ApiError(400, "Please attach at least one image file");
  }

  if (existingCount + files.length > MAX_IMAGES_PER_TURF) {
    throw new ApiError(
      400,
      `A turf can have at most ${MAX_IMAGES_PER_TURF} images (${existingCount} already uploaded)`,
    );
  }

  const maxSortAgg = await prisma.turfImage.aggregate({
    where: { turfId },
    _max: { sortOrder: true },
  });
  const startOrder = (maxSortAgg._max.sortOrder ?? -1) + 1;

  const uploaded: UploadedImageResult[] = [];
  try {
    for (const file of files) {
      const result = await uploadTurfImageBuffer(file.buffer, turfId);
      uploaded.push(result);
    }

    const updatedTurf = await prisma.$transaction(async (tx) => {
      await tx.turfImage.createMany({
        data: uploaded.map((item, index) => ({
          turfId,
          url: item.url,
          publicId: item.publicId,
          sortOrder: startOrder + index,
        })),
      });

      return tx.turf.findUniqueOrThrow({
        where: { id: turfId },
        include: TURF_INCLUDE,
      });
    });

    return serializeOneTurf(updatedTurf);
  } catch (error) {
    // Best-effort cleanup of newly uploaded Cloudinary assets if batch/DB fails
    for (const item of uploaded) {
      try {
        await deleteCloudinaryAsset(item.publicId);
      } catch (cleanupError) {
        console.error(
          `Failed to clean up Cloudinary asset ${item.publicId}:`,
          cleanupError,
        );
      }
    }
    throw error;
  }
}

export async function deleteTurfImage(
  actor: Actor,
  turfId: string,
  imageId: string,
): Promise<SerializedTurf> {
  const turf = await prisma.turf.findUnique({
    where: { id: turfId },
    select: { id: true, ownerId: true },
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  if (turf.ownerId !== actor.id && actor.role !== Role.ADMIN) {
    throw new ApiError(
      403,
      "You do not have permission to delete images for this turf",
    );
  }

  const image = await prisma.turfImage.findFirst({
    where: { id: imageId, turfId },
    select: { id: true, publicId: true },
  });

  if (!image) {
    throw new ApiError(404, "Image not found for this turf");
  }

  if (image.publicId && isCloudinaryConfigured) {
    try {
      await deleteCloudinaryAsset(image.publicId);
    } catch (error) {
      console.error(
        `Failed to delete Cloudinary asset ${image.publicId}:`,
        error,
      );
    }
  }

  await prisma.turfImage.delete({ where: { id: image.id } });

  const updatedTurf = await prisma.turf.findUniqueOrThrow({
    where: { id: turfId },
    include: TURF_INCLUDE,
  });

  return serializeOneTurf(updatedTurf);
}

export async function listAdminTurfs(
  query: AdminListTurfsQuery,
): Promise<PaginatedTurfsResult> {
  const { status, search, page, limit } = query;

  const where: Prisma.TurfWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { area: { contains: search, mode: "insensitive" } },
            { address: { contains: search, mode: "insensitive" } },
            { owner: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.turf.findMany({
      where,
      include: TURF_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.turf.count({ where }),
  ]);

  const turfs = await serializeManyTurfs(rows);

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

export async function moderateTurf(
  turfId: string,
  input: ModerateTurfInput,
): Promise<SerializedTurf> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.turf.findUnique({
      where: { id: turfId },
      select: { id: true, name: true, ownerId: true, rejectionReason: true },
    });

    if (!existing) {
      throw new ApiError(404, "Turf not found");
    }

    const rejectionReason =
      input.status === TurfStatus.REJECTED
        ? input.rejectionReason!
        : input.status === TurfStatus.APPROVED
          ? null
          : existing.rejectionReason;

    const turf = await tx.turf.update({
      where: { id: turfId },
      data: {
        status: input.status,
        rejectionReason,
      },
      include: TURF_INCLUDE,
    });

    const notificationData =
      input.status === TurfStatus.APPROVED
        ? {
            type: NotificationType.TURF_APPROVED,
            title: `${turf.name} has been approved`,
            message:
              "Your turf is now live in public search results and ready for bookings.",
          }
        : input.status === TurfStatus.REJECTED
          ? {
              type: NotificationType.GENERAL,
              title: `${turf.name} requires updates`,
              message: `Rejection reason: ${rejectionReason}`,
            }
          : {
              type: NotificationType.GENERAL,
              title: `${turf.name} has been suspended`,
              message:
                "Your turf listing was suspended by an administrator. Please contact support.",
            };

    await tx.notification.create({
      data: {
        userId: existing.ownerId,
        type: notificationData.type,
        title: notificationData.title,
        message: notificationData.message,
        link: "/dashboard/owner/turfs",
      },
    });

    return turf;
  });

  return serializeOneTurf(updated);
}
