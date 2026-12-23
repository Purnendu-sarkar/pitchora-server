import type { Prisma } from "@prisma/client";

export const TURF_INCLUDE = {
  images: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      url: true,
      sortOrder: true,
    },
  },
  owner: {
    select: {
      id: true,
      name: true,
      avatarUrl: true,
    },
  },
} satisfies Prisma.TurfInclude;

export type TurfWithRelations = Prisma.TurfGetPayload<{
  include: typeof TURF_INCLUDE;
}>;

export interface TurfRatingStats {
  avgRating: number | null;
  reviewCount: number;
}

export interface SerializedTurf {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  sportType: TurfWithRelations["sportType"];
  area: string;
  address: string;
  city: string;
  pricePerHour: number;
  openingHour: number;
  closingHour: number;
  amenities: string[];
  status: TurfWithRelations["status"];
  rejectionReason: string | null;
  images: TurfWithRelations["images"];
  owner: TurfWithRelations["owner"];
  avgRating: number | null;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export function serializeTurf(
  turf: TurfWithRelations,
  ratingStats: TurfRatingStats = { avgRating: null, reviewCount: 0 },
): SerializedTurf {
  return {
    id: turf.id,
    ownerId: turf.ownerId,
    name: turf.name,
    slug: turf.slug,
    description: turf.description,
    sportType: turf.sportType,
    area: turf.area,
    address: turf.address,
    city: turf.city,
    pricePerHour: turf.pricePerHour,
    openingHour: turf.openingHour,
    closingHour: turf.closingHour,
    amenities: turf.amenities,
    status: turf.status,
    rejectionReason: turf.rejectionReason,
    images: turf.images,
    owner: turf.owner,
    avgRating: ratingStats.avgRating,
    reviewCount: ratingStats.reviewCount,
    createdAt: turf.createdAt,
    updatedAt: turf.updatedAt,
  };
}
