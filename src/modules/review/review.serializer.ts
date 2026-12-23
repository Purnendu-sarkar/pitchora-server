import type { Prisma } from "@prisma/client";

export const REVIEW_INCLUDE = {
  player: {
    select: {
      id: true,
      name: true,
      avatarUrl: true,
    },
  },
} satisfies Prisma.ReviewInclude;

export type ReviewWithPlayer = Prisma.ReviewGetPayload<{
  include: typeof REVIEW_INCLUDE;
}>;

export interface SerializedReview {
  id: string;
  turfId: string;
  bookingId: string | null;
  rating: number;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
  player: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
  isMine: boolean;
}

export function serializeReview(
  review: ReviewWithPlayer,
  viewerId?: string,
): SerializedReview {
  return {
    id: review.id,
    turfId: review.turfId,
    bookingId: review.bookingId,
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    player: {
      id: review.player.id,
      name: review.player.name,
      avatarUrl: review.player.avatarUrl,
    },
    isMine: Boolean(viewerId && review.playerId === viewerId),
  };
}
