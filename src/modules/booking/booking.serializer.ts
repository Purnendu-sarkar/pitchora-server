import { Role, type Prisma } from "@prisma/client";
import { formatDbDateToYmd } from "../../utils/dhaka-time.js";

export const BOOKING_INCLUDE = {
  turf: {
    select: {
      id: true,
      name: true,
      slug: true,
      area: true,
      address: true,
      sportType: true,
      ownerId: true,
      images: {
        orderBy: { sortOrder: "asc" as const },
        take: 1,
        select: {
          id: true,
          url: true,
        },
      },
      owner: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  player: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatarUrl: true,
    },
  },
  review: {
    select: {
      id: true,
    },
  },
} satisfies Prisma.BookingInclude;

export type BookingWithRelations = Prisma.BookingGetPayload<{
  include: typeof BOOKING_INCLUDE;
}>;

export interface SerializedBookingPlayer {
  id: string;
  name: string;
  avatarUrl: string | null;
  phone?: string | null;
  email?: string;
}

export interface SerializedBookingReview {
  id: string;
  rating: number;
  comment: string | null;
}

export interface SerializedBooking {
  id: string;
  playerId: string;
  turfId: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  pricePerHour: number;
  totalPrice: number;
  status: BookingWithRelations["status"];
  paymentStatus: BookingWithRelations["paymentStatus"];
  teamName: string | null;
  note: string | null;
  holdExpiresAt: Date | null;
  approvedAt: Date | null;
  cancelledAt: Date | null;
  completedAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  hasReview: boolean;
  myReview: SerializedBookingReview | null;
  turf: BookingWithRelations["turf"];
  player: SerializedBookingPlayer;
}

export function serializeBooking(
  booking: BookingWithRelations,
  viewerRole: Role,
  turfReview: SerializedBookingReview | null = null,
): SerializedBooking {
  // Never expose another user's email or phone to players; owners see player name + phone; admins see all.
  const player: SerializedBookingPlayer =
    viewerRole === Role.ADMIN
      ? {
          id: booking.player.id,
          name: booking.player.name,
          email: booking.player.email,
          phone: booking.player.phone,
          avatarUrl: booking.player.avatarUrl,
        }
      : viewerRole === Role.TURF_OWNER
        ? {
            id: booking.player.id,
            name: booking.player.name,
            phone: booking.player.phone,
            avatarUrl: booking.player.avatarUrl,
          }
        : {
            id: booking.player.id,
            name: booking.player.name,
            avatarUrl: booking.player.avatarUrl,
          };

  return {
    id: booking.id,
    playerId: booking.playerId,
    turfId: booking.turfId,
    bookingDate: formatDbDateToYmd(booking.bookingDate),
    startHour: booking.startHour,
    endHour: booking.endHour,
    pricePerHour: booking.pricePerHour,
    totalPrice: booking.totalPrice,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    teamName: booking.teamName,
    note: booking.note,
    holdExpiresAt: booking.holdExpiresAt,
    approvedAt: booking.approvedAt,
    cancelledAt: booking.cancelledAt,
    completedAt: booking.completedAt,
    cancelReason: booking.cancelReason,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    hasReview: Boolean(turfReview ?? booking.review),
    myReview: turfReview,
    turf: booking.turf,
    player,
  };
}
