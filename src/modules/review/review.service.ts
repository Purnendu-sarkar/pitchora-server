import { BookingStatus, Prisma, TurfStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { syncBookingLifecycles } from "../booking/booking.service.js";
import { notifyOwnerNewReview } from "../notification/notification.service.js";
import type { PaginationMeta } from "../turf/turf.service.js";
import type {
  CreateReviewInput,
  ListTurfReviewsQuery,
  UpdateReviewInput,
} from "./review.schema.js";
import {
  REVIEW_INCLUDE,
  serializeReview,
  type SerializedReview,
} from "./review.serializer.js";

export interface RatingDistributionItem {
  rating: number;
  count: number;
}

export interface TurfReviewsSummary {
  avgRating: number | null;
  reviewCount: number;
  distribution: RatingDistributionItem[];
}

export interface ListTurfReviewsResult {
  items: SerializedReview[];
  pagination: PaginationMeta;
  summary: TurfReviewsSummary;
}

export type ReviewEligibilityReason =
  | "NO_COMPLETED_BOOKING"
  | "ALREADY_REVIEWED"
  | null;

export interface ReviewEligibilityResult {
  canReview: boolean;
  reason: ReviewEligibilityReason;
  myReview: SerializedReview | null;
}

async function findApprovedTurfBySlug(slug: string) {
  const turf = await prisma.turf.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      ownerId: true,
      status: true,
    },
  });

  if (!turf || turf.status !== TurfStatus.APPROVED) {
    throw new ApiError(404, "Turf not found");
  }

  return turf;
}

export async function listTurfReviews(
  slug: string,
  query: ListTurfReviewsQuery,
  viewerId?: string,
): Promise<ListTurfReviewsResult> {
  const turf = await findApprovedTurfBySlug(slug);
  const { page, limit } = query;
  const skip = (page - 1) * limit;

  const [rows, total, grouped] = await Promise.all([
    prisma.review.findMany({
      where: { turfId: turf.id },
      include: REVIEW_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.review.count({
      where: { turfId: turf.id },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where: { turfId: turf.id },
      _count: { _all: true },
    }),
  ]);

  const countByRating = new Map<number, number>(
    grouped.map((row) => [row.rating, row._count._all]),
  );

  const distribution: RatingDistributionItem[] = [5, 4, 3, 2, 1].map(
    (rating) => ({
      rating,
      count: countByRating.get(rating) ?? 0,
    }),
  );

  let weightedSum = 0;
  let reviewCount = 0;
  for (const item of distribution) {
    weightedSum += item.rating * item.count;
    reviewCount += item.count;
  }

  const avgRating =
    reviewCount > 0 ? Math.round((weightedSum / reviewCount) * 10) / 10 : null;

  return {
    items: rows.map((row) => serializeReview(row, viewerId)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    summary: {
      avgRating,
      reviewCount,
      distribution,
    },
  };
}

export async function getReviewEligibility(
  playerId: string,
  slug: string,
): Promise<ReviewEligibilityResult> {
  await syncBookingLifecycles();
  const turf = await findApprovedTurfBySlug(slug);

  const [existingReview, completedBooking] = await Promise.all([
    prisma.review.findUnique({
      where: {
        playerId_turfId: {
          playerId,
          turfId: turf.id,
        },
      },
      include: REVIEW_INCLUDE,
    }),
    prisma.booking.findFirst({
      where: {
        playerId,
        turfId: turf.id,
        status: BookingStatus.COMPLETED,
      },
      orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }],
      select: { id: true },
    }),
  ]);

  if (existingReview) {
    return {
      canReview: false,
      reason: "ALREADY_REVIEWED",
      myReview: serializeReview(existingReview, playerId),
    };
  }

  if (!completedBooking) {
    return {
      canReview: false,
      reason: "NO_COMPLETED_BOOKING",
      myReview: null,
    };
  }

  return {
    canReview: true,
    reason: null,
    myReview: null,
  };
}

export async function createTurfReview(
  playerId: string,
  slug: string,
  input: CreateReviewInput,
): Promise<SerializedReview> {
  await syncBookingLifecycles();
  const turf = await findApprovedTurfBySlug(slug);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const [completedBooking, existingReview] = await Promise.all([
        tx.booking.findFirst({
          where: {
            playerId,
            turfId: turf.id,
            status: BookingStatus.COMPLETED,
          },
          orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }],
          select: { id: true },
        }),
        tx.review.findUnique({
          where: {
            playerId_turfId: {
              playerId,
              turfId: turf.id,
            },
          },
          select: { id: true },
        }),
      ]);

      if (existingReview) {
        throw new ApiError(409, "You have already reviewed this turf");
      }

      if (!completedBooking) {
        throw new ApiError(
          403,
          "You can only review a turf after completing a booking there",
        );
      }

      const review = await tx.review.create({
        data: {
          playerId,
          turfId: turf.id,
          bookingId: completedBooking.id,
          rating: input.rating,
          comment: input.comment ?? null,
        },
        include: REVIEW_INCLUDE,
      });

      await notifyOwnerNewReview(
        {
          ownerId: turf.ownerId,
          playerName: review.player.name,
          turfName: turf.name,
          turfSlug: turf.slug,
          rating: review.rating,
        },
        tx,
      );

      return review;
    });

    return serializeReview(created, playerId);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ApiError(409, "You have already reviewed this turf");
    }
    throw error;
  }
}

export async function updateReview(
  playerId: string,
  reviewId: string,
  input: UpdateReviewInput,
): Promise<SerializedReview> {
  const existing = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, playerId: true },
  });

  if (!existing || existing.playerId !== playerId) {
    throw new ApiError(404, "Review not found");
  }

  const updated = await prisma.review.update({
    where: { id: reviewId },
    data: {
      ...(input.rating !== undefined ? { rating: input.rating } : {}),
      ...(input.comment !== undefined ? { comment: input.comment } : {}),
    },
    include: REVIEW_INCLUDE,
  });

  return serializeReview(updated, playerId);
}

export async function deleteReview(
  playerId: string,
  reviewId: string,
): Promise<{ id: string }> {
  const existing = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, playerId: true },
  });

  if (!existing || existing.playerId !== playerId) {
    throw new ApiError(404, "Review not found");
  }

  await prisma.review.delete({
    where: { id: reviewId },
  });

  return { id: reviewId };
}
