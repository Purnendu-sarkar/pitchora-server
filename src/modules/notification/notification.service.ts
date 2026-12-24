import {
  NotificationType,
  Prisma,
  Role,
  TurfStatus,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import type { PaginationMeta } from "../turf/turf.service.js";
import type { ListNotificationsQuery } from "./notification.schema.js";

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
}

export interface SerializedNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
}

export interface PaginatedNotificationsResult {
  notifications: SerializedNotification[];
  meta: PaginationMeta;
}

type DbClient = Prisma.TransactionClient | typeof prisma;

function getDb(tx?: Prisma.TransactionClient): DbClient {
  return tx ?? prisma;
}

export async function createNotification(
  input: CreateNotificationInput,
  tx?: Prisma.TransactionClient,
) {
  return getDb(tx).notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      link: input.link ?? null,
    },
  });
}

export async function createNotifications(
  inputs: CreateNotificationInput[],
  tx?: Prisma.TransactionClient,
) {
  if (inputs.length === 0) {
    return { count: 0 };
  }

  return getDb(tx).notification.createMany({
    data: inputs.map((input) => ({
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      link: input.link ?? null,
    })),
  });
}

// --- Centralized domain event helpers (all title/message/link conventions in one place) ---

export async function notifyBookingRequest(
  params: {
    ownerId: string;
    turfName: string;
    playerName: string;
    bookingDate: string;
    slotLabel: string;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotification(
    {
      userId: params.ownerId,
      type: NotificationType.BOOKING_REQUEST,
      title: `New booking request for ${params.turfName}`,
      message: `${params.playerName} requested ${params.bookingDate} at ${params.slotLabel}.`,
      link: "/dashboard/owner/bookings",
    },
    tx,
  );
}

export async function notifyBookingApproved(
  params: {
    playerId: string;
    turfName: string;
    bookingDate: string;
    slotLabel: string;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotification(
    {
      userId: params.playerId,
      type: NotificationType.BOOKING_APPROVED,
      title: `Booking approved at ${params.turfName}`,
      message: `Your slot on ${params.bookingDate} at ${params.slotLabel} is approved. Complete payment before the hold expires.`,
      link: "/dashboard/player/bookings",
    },
    tx,
  );
}

export async function notifyBookingCompleted(
  params: {
    playerId: string;
    turfName: string;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotification(
    {
      userId: params.playerId,
      type: NotificationType.GENERAL,
      title: `Your game at ${params.turfName} is complete — how was it?`,
      message: `Share a quick rating and review for ${params.turfName} to help other players.`,
      link: "/dashboard/player/bookings",
    },
    tx,
  );
}

export async function notifyBookingRejected(
  params: {
    playerId: string;
    turfName: string;
    bookingDate: string;
    slotLabel: string;
    reason?: string;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotification(
    {
      userId: params.playerId,
      type: NotificationType.BOOKING_REJECTED,
      title: `Booking rejected at ${params.turfName}`,
      message: params.reason
        ? `Your request for ${params.bookingDate} at ${params.slotLabel} was rejected: ${params.reason}`
        : `Your request for ${params.bookingDate} at ${params.slotLabel} was rejected by the turf owner.`,
      link: "/dashboard/player/bookings",
    },
    tx,
  );
}

export async function notifyBookingCancelled(
  params: {
    actorRole: Role;
    playerId: string;
    playerName: string;
    ownerId: string;
    turfName: string;
    slotText: string;
    reason?: string;
  },
  tx?: Prisma.TransactionClient,
) {
  const items: CreateNotificationInput[] = [];

  if (params.actorRole === Role.ADMIN) {
    items.push(
      {
        userId: params.playerId,
        type: NotificationType.BOOKING_CANCELLED,
        title: `Booking cancelled at ${params.turfName}`,
        message: `Your booking for ${params.slotText} was cancelled by an admin.`,
        link: "/dashboard/player/bookings",
      },
      {
        userId: params.ownerId,
        type: NotificationType.BOOKING_CANCELLED,
        title: `Booking cancelled at ${params.turfName}`,
        message: `Booking for ${params.slotText} was cancelled by an admin.`,
        link: "/dashboard/owner/bookings",
      },
    );
  } else if (params.actorRole === Role.TURF_OWNER) {
    items.push({
      userId: params.playerId,
      type: NotificationType.BOOKING_CANCELLED,
      title: `Booking cancelled at ${params.turfName}`,
      message: params.reason
        ? `The turf owner cancelled your booking for ${params.slotText}: ${params.reason}`
        : `The turf owner cancelled your booking for ${params.slotText}.`,
      link: "/dashboard/player/bookings",
    });
  } else {
    items.push({
      userId: params.ownerId,
      type: NotificationType.BOOKING_CANCELLED,
      title: "Booking cancelled by player",
      message: `${params.playerName} cancelled their booking at ${params.turfName} for ${params.slotText}.`,
      link: "/dashboard/owner/bookings",
    });
  }

  return createNotifications(items, tx);
}

export async function notifyPaymentConfirmed(
  params: {
    playerId: string;
    playerName: string;
    ownerId: string;
    turfName: string;
    bookingDate: string;
    slotLabel: string;
    amountTaka: number;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotifications(
    [
      {
        userId: params.playerId,
        type: NotificationType.PAYMENT_SUCCESS,
        title: "Payment successful, booking confirmed",
        message: `Your slot at ${params.turfName} on ${params.bookingDate} (${params.slotLabel}) is confirmed.`,
        link: "/dashboard/player/bookings",
      },
      {
        userId: params.ownerId,
        type: NotificationType.PAYMENT_SUCCESS,
        title: "New confirmed booking",
        message: `${params.playerName} paid BDT ${params.amountTaka.toLocaleString("en-US")} for ${params.turfName} on ${params.bookingDate} (${params.slotLabel}).`,
        link: "/dashboard/owner/bookings",
      },
    ],
    tx,
  );
}

export async function notifyAdminsTurfPending(
  params: {
    title: string;
    message: string;
    link?: string;
  },
  tx?: Prisma.TransactionClient,
) {
  const admins = await getDb(tx).user.findMany({
    where: { role: Role.ADMIN, status: UserStatus.ACTIVE },
    select: { id: true },
  });

  if (admins.length === 0) {
    return { count: 0 };
  }

  return createNotifications(
    admins.map((admin) => ({
      userId: admin.id,
      type: NotificationType.GENERAL,
      title: params.title,
      message: params.message,
      link: params.link ?? "/dashboard/admin/turfs",
    })),
    tx,
  );
}

export async function notifyOwnerTurfModerated(
  params: {
    ownerId: string;
    turfName: string;
    status: TurfStatus;
    rejectionReason?: string | null;
  },
  tx?: Prisma.TransactionClient,
) {
  const content =
    params.status === TurfStatus.APPROVED
      ? {
          type: NotificationType.TURF_APPROVED,
          title: `${params.turfName} has been approved`,
          message:
            "Your turf is now live in public search results and ready for bookings.",
        }
      : params.status === TurfStatus.REJECTED
        ? {
            type: NotificationType.GENERAL,
            title: `${params.turfName} requires updates`,
            message: `Rejection reason: ${params.rejectionReason ?? "Please review admin feedback."}`,
          }
        : {
            type: NotificationType.GENERAL,
            title: `${params.turfName} has been suspended`,
            message:
              "Your turf listing was suspended by an administrator. Please contact support.",
          };

  return createNotification(
    {
      userId: params.ownerId,
      type: content.type,
      title: content.title,
      message: content.message,
      link: "/dashboard/owner/turfs",
    },
    tx,
  );
}

export async function notifyOwnerNewReview(
  params: {
    ownerId: string;
    playerName: string;
    turfName: string;
    turfSlug: string;
    rating: number;
  },
  tx?: Prisma.TransactionClient,
) {
  return createNotification(
    {
      userId: params.ownerId,
      type: NotificationType.GENERAL,
      title: `New ${params.rating}-star review on ${params.turfName}`,
      message: `${params.playerName} left a ${params.rating}/5 rating after playing at ${params.turfName}.`,
      link: `/turfs/${params.turfSlug}#reviews`,
    },
    tx,
  );
}

// --- Query / read-state services ---

export async function listNotifications(
  userId: string,
  query: ListNotificationsQuery,
): Promise<PaginatedNotificationsResult> {
  const { unreadOnly, page, limit } = query;
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(unreadOnly ? { isRead: false } : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        link: true,
        isRead: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    notifications: rows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getUnreadNotificationCount(
  userId: string,
): Promise<{ count: number }> {
  const count = await prisma.notification.count({
    where: { userId, isRead: false },
  });
  return { count };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<SerializedNotification> {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      link: true,
      isRead: true,
      createdAt: true,
    },
  });

  if (!existing) {
    throw new ApiError(404, "Notification not found");
  }

  if (existing.isRead) {
    return existing;
  }

  return prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      link: true,
      isRead: true,
      createdAt: true,
    },
  });
}

export async function markAllNotificationsRead(
  userId: string,
): Promise<{ updated: number }> {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
  return { updated: result.count };
}
