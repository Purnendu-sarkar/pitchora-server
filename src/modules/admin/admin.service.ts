import {
  BookingStatus,
  NotificationType,
  PaymentAttemptStatus,
  PaymentStatus,
  Prisma,
  Role,
  SportType,
  TurfStatus,
  UserStatus,
} from "@prisma/client";
import { buildRoleChangedEmail } from "../../lib/email-templates.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { formatDbDateToYmd } from "../../utils/dhaka-time.js";
import {
  SAFE_USER_SELECT,
  serializeUser,
  type SafeUser,
} from "../../utils/serialize-user.js";
import { syncBookingLifecycles } from "../booking/booking.service.js";
import { createNotification } from "../notification/notification.service.js";
import type { ListUsersQuery } from "./admin.schema.js";

export interface AdminUserPlayerStats {
  bookingsSummary: {
    total: number;
    byStatus: Record<string, number>;
  };
  recentBookings: Array<{
    id: string;
    bookingDate: string;
    startHour: number;
    endHour: number;
    totalPrice: number;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    turf: {
      id: string;
      name: string;
      slug: string;
      area: string;
    };
  }>;
  paymentsSummary: {
    totalPaid: number;
  };
  recentPayments: Array<{
    id: string;
    transactionId: string;
    amount: number;
    status: PaymentAttemptStatus;
    paidAt: Date | null;
    createdAt: Date;
    turfName: string;
  }>;
  wishlistCount: number;
  wishlistTurfs: Array<{
    id: string;
    name: string;
    slug: string;
    area: string;
    pricePerHour: number;
    thumbUrl: string | null;
  }>;
  reviewsSummary: {
    count: number;
    avgRating: number | null;
  };
  recentReviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    createdAt: Date;
    turf: {
      name: string;
      slug: string;
    };
  }>;
}

export interface AdminUserOwnerStats {
  turfCount: number;
  turfs: Array<{
    id: string;
    name: string;
    slug: string;
    area: string;
    sportType: SportType;
    pricePerHour: number;
    status: TurfStatus;
    thumbUrl: string | null;
    bookingsCount: number;
  }>;
  bookingsSummary: {
    total: number;
    byStatus: Record<string, number>;
  };
  earningsTotal: number;
}

export interface AdminUserAdminStats {
  bookingsCount: number;
  reviewsCount: number;
  turfsCount: number;
}

export interface AdminUserDetailsResult {
  user: SafeUser;
  playerStats: AdminUserPlayerStats | null;
  ownerStats: AdminUserOwnerStats | null;
  adminStats: AdminUserAdminStats | null;
}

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

const ROLE_CHANGE_NOTIFICATIONS: Record<
  Role,
  { title: string; message: string; link: string }
> = {
  [Role.ADMIN]: {
    title: "You have been granted Admin access",
    message:
      "Your role was updated to Admin. You can now manage users, turf approvals, bookings, and payments.",
    link: "/dashboard/admin",
  },
  [Role.TURF_OWNER]: {
    title: "Your account role is now Turf Owner",
    message:
      "An administrator updated your role to Turf Owner. Add your turf listing and manage booking requests.",
    link: "/dashboard/owner",
  },
  [Role.PLAYER]: {
    title: "Your account role is now Player",
    message:
      "An administrator updated your role to Player. Browse approved turfs and book your next hour.",
    link: "/dashboard/player",
  },
};

export async function updateUserRole(
  targetUserId: string,
  nextRole: Role,
  actorUserId: string,
): Promise<SafeUser> {
  if (targetUserId === actorUserId) {
    throw new ApiError(400, "You cannot change your own role");
  }

  const { user, roleChanged } = await prisma.$transaction(async (tx) => {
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

    const didRoleChange = target.role !== nextRole;

    if (didRoleChange) {
      await createNotification(
        {
          userId: updated.id,
          type: NotificationType.GENERAL,
          ...ROLE_CHANGE_NOTIFICATIONS[nextRole],
        },
        tx,
      );
    }

    return {
      user: serializeUser(updated),
      roleChanged: didRoleChange,
    };
  });

  if (roleChanged) {
    const roleEmail = buildRoleChangedEmail({
      name: user.name,
      role: nextRole,
    });
    void sendMail({ to: user.email, ...roleEmail });
  }

  return user;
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

function summarizeBookingGroups(
  groups: Array<{ status: BookingStatus; _count: { _all: number } }>,
): { total: number; byStatus: Record<string, number> } {
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const row of groups) {
    byStatus[row.status] = row._count._all;
    total += row._count._all;
  }
  return { total, byStatus };
}

export async function getAdminUserDetails(
  userId: string,
): Promise<AdminUserDetailsResult> {
  await syncBookingLifecycles();

  const rawUser = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!rawUser) {
    throw new ApiError(404, "User not found");
  }

  const user = serializeUser(rawUser);

  if (user.role === Role.PLAYER) {
    const [
      bookingGroups,
      recentBookings,
      paidAgg,
      recentPayments,
      wishlistCount,
      wishlistRows,
      reviewAgg,
      recentReviews,
    ] = await Promise.all([
      prisma.booking.groupBy({
        by: ["status"],
        where: { playerId: user.id },
        _count: { _all: true },
      }),
      prisma.booking.findMany({
        where: { playerId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          bookingDate: true,
          startHour: true,
          endHour: true,
          totalPrice: true,
          status: true,
          paymentStatus: true,
          turf: {
            select: {
              id: true,
              name: true,
              slug: true,
              area: true,
            },
          },
        },
      }),
      prisma.payment.aggregate({
        where: {
          booking: { playerId: user.id },
          status: PaymentAttemptStatus.SUCCESS,
        },
        _sum: { amount: true },
      }),
      prisma.payment.findMany({
        where: { booking: { playerId: user.id } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          transactionId: true,
          amount: true,
          status: true,
          paidAt: true,
          createdAt: true,
          booking: {
            select: {
              turf: { select: { name: true } },
            },
          },
        },
      }),
      prisma.wishlist.count({ where: { userId: user.id } }),
      prisma.wishlist.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          turf: {
            select: {
              id: true,
              name: true,
              slug: true,
              area: true,
              pricePerHour: true,
              images: {
                orderBy: { sortOrder: "asc" },
                take: 1,
                select: { url: true },
              },
            },
          },
        },
      }),
      prisma.review.aggregate({
        where: { playerId: user.id },
        _count: { _all: true },
        _avg: { rating: true },
      }),
      prisma.review.findMany({
        where: { playerId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          turf: { select: { name: true, slug: true } },
        },
      }),
    ]);

    const reviewCount = reviewAgg._count._all;
    const avgRating =
      reviewCount > 0 && reviewAgg._avg.rating !== null
        ? Math.round(reviewAgg._avg.rating * 10) / 10
        : null;

    return {
      user,
      playerStats: {
        bookingsSummary: summarizeBookingGroups(bookingGroups),
        recentBookings: recentBookings.map((b) => ({
          id: b.id,
          bookingDate: formatDbDateToYmd(b.bookingDate),
          startHour: b.startHour,
          endHour: b.endHour,
          totalPrice: b.totalPrice,
          status: b.status,
          paymentStatus: b.paymentStatus,
          turf: b.turf,
        })),
        paymentsSummary: {
          totalPaid: paidAgg._sum.amount ?? 0,
        },
        recentPayments: recentPayments.map((p) => ({
          id: p.id,
          transactionId: p.transactionId,
          amount: p.amount,
          status: p.status,
          paidAt: p.paidAt,
          createdAt: p.createdAt,
          turfName: p.booking.turf.name,
        })),
        wishlistCount,
        wishlistTurfs: wishlistRows.map((w) => ({
          id: w.turf.id,
          name: w.turf.name,
          slug: w.turf.slug,
          area: w.turf.area,
          pricePerHour: w.turf.pricePerHour,
          thumbUrl: w.turf.images[0]?.url ?? null,
        })),
        reviewsSummary: {
          count: reviewCount,
          avgRating,
        },
        recentReviews,
      },
      ownerStats: null,
      adminStats: null,
    };
  }

  if (user.role === Role.TURF_OWNER) {
    const [turfCount, turfs, bookingGroups, earningsAgg] = await Promise.all([
      prisma.turf.count({ where: { ownerId: user.id } }),
      prisma.turf.findMany({
        where: { ownerId: user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          name: true,
          slug: true,
          area: true,
          sportType: true,
          pricePerHour: true,
          status: true,
          images: {
            orderBy: { sortOrder: "asc" },
            take: 1,
            select: { url: true },
          },
          _count: {
            select: { bookings: true },
          },
        },
      }),
      prisma.booking.groupBy({
        by: ["status"],
        where: { turf: { ownerId: user.id } },
        _count: { _all: true },
      }),
      prisma.payment.aggregate({
        where: {
          booking: { turf: { ownerId: user.id } },
          status: PaymentAttemptStatus.SUCCESS,
        },
        _sum: { amount: true },
      }),
    ]);

    return {
      user,
      playerStats: null,
      ownerStats: {
        turfCount,
        turfs: turfs.map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          area: t.area,
          sportType: t.sportType,
          pricePerHour: t.pricePerHour,
          status: t.status,
          thumbUrl: t.images[0]?.url ?? null,
          bookingsCount: t._count.bookings,
        })),
        bookingsSummary: summarizeBookingGroups(bookingGroups),
        earningsTotal: earningsAgg._sum.amount ?? 0,
      },
      adminStats: null,
    };
  }

  const [bookingsCount, reviewsCount, turfsCount] = await Promise.all([
    prisma.booking.count({ where: { playerId: user.id } }),
    prisma.review.count({ where: { playerId: user.id } }),
    prisma.turf.count({ where: { ownerId: user.id } }),
  ]);

  return {
    user,
    playerStats: null,
    ownerStats: null,
    adminStats: {
      bookingsCount,
      reviewsCount,
      turfsCount,
    },
  };
}
