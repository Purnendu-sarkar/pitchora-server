import {
  BookingStatus,
  PaymentAttemptStatus,
  PaymentStatus,
  Role,
  TurfStatus,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import {
  addDaysToYmd,
  dhakaSlotStartUtc,
  getDhakaNow,
  parseDateOnlyToUtc,
} from "../../utils/dhaka-time.js";
import {
  BOOKING_INCLUDE,
  serializeBooking,
  type SerializedBooking,
} from "../booking/booking.serializer.js";
import { syncBookingLifecycles } from "../booking/booking.service.js";
import {
  PAYMENT_INCLUDE,
  serializePayment,
  type SerializedPayment,
} from "../payment/payment.serializer.js";

export interface StatusCountItem {
  status: BookingStatus;
  count: number;
}

export interface RoleCountItem {
  role: Role;
  count: number;
}

export interface DailyBookingPoint {
  date: string;
  label: string;
  bookings: number;
}

export interface DailyRevenuePoint {
  date: string;
  label: string;
  amount: number;
}

export interface TopTurfItem {
  turfId: string;
  name: string;
  bookings: number;
  earned: number;
}

export interface PlayerDashboardStats {
  totalBookings: number;
  upcomingBookings: number;
  completedBookings: number;
  totalSpent: number;
  pendingApprovals: number;
  awaitingPayment: number;
  awaitingReview: number;
  reviewsGivenCount: number;
  averageRatingGiven: number | null;
  recentBookings: SerializedBooking[];
  bookingsByStatus: StatusCountItem[];
  last7Days: DailyBookingPoint[];
}

export interface OwnerDashboardStats {
  totalTurfs: number;
  approvedTurfs: number;
  pendingTurfs: number;
  totalBookings: number;
  pendingRequests: number;
  upcomingBookings: number;
  totalEarned: number;
  thisMonthEarned: number;
  recentBookings: SerializedBooking[];
  bookingsByStatus: StatusCountItem[];
  revenueLast7Days: DailyRevenuePoint[];
  topTurfs: TopTurfItem[];
}

export interface AdminDashboardStats {
  totalUsers: number;
  totalPlayers: number;
  totalOwners: number;
  blockedUsers: number;
  totalTurfs: number;
  pendingTurfs: number;
  totalBookings: number;
  totalRevenue: number;
  successPayments: number;
  recentBookings: SerializedBooking[];
  recentPayments: SerializedPayment[];
  bookingsByStatus: StatusCountItem[];
  revenueLast7Days: DailyRevenuePoint[];
  usersByRole: RoleCountItem[];
}

interface RawDailyCountRow {
  day: string;
  value: number;
}

const BOOKING_STATUS_ORDER: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.APPROVED,
  BookingStatus.PENDING_APPROVAL,
  BookingStatus.COMPLETED,
  BookingStatus.CANCELLED,
  BookingStatus.REJECTED,
  BookingStatus.EXPIRED,
];

const ROLE_ORDER: Role[] = [Role.PLAYER, Role.TURF_OWNER, Role.ADMIN];

function formatShortDayLabel(ymd: string): string {
  return parseDateOnlyToUtc(ymd).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function buildLast7DhakaDays(todayYmd: string): string[] {
  const days: string[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    days.push(addDaysToYmd(todayYmd, offset));
  }
  return days;
}

function buildDashboardTimeContext(now: Date = new Date()) {
  const dhakaNow = getDhakaNow(now);
  const todayUtc = parseDateOnlyToUtc(dhakaNow.dateStr);
  const last7Days = buildLast7DhakaDays(dhakaNow.dateStr);
  const windowStartUtc = dhakaSlotStartUtc(last7Days[0]!, 0);
  const monthStartYmd = `${dhakaNow.dateStr.slice(0, 7)}-01`;
  const monthStartUtc = dhakaSlotStartUtc(monthStartYmd, 0);

  return {
    dhakaNow,
    todayUtc,
    last7Days,
    windowStartUtc,
    monthStartUtc,
    upcomingDateFilter: {
      OR: [
        { bookingDate: { gt: todayUtc } },
        { bookingDate: todayUtc, endHour: { gt: dhakaNow.hour } },
      ],
    },
  };
}

function formatStatusCounts(
  grouped: Array<{ status: BookingStatus; _count: { _all: number } }>,
): StatusCountItem[] {
  const byStatus = new Map<BookingStatus, number>();
  for (const row of grouped) {
    byStatus.set(row.status, row._count._all);
  }

  return BOOKING_STATUS_ORDER.filter((status) => byStatus.has(status)).map(
    (status) => ({
      status,
      count: byStatus.get(status) ?? 0,
    }),
  );
}

function fill7DayBookings(
  days: string[],
  rows: RawDailyCountRow[],
): DailyBookingPoint[] {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.value)]));
  return days.map((date) => ({
    date,
    label: formatShortDayLabel(date),
    bookings: byDay.get(date) ?? 0,
  }));
}

function fill7DayRevenue(
  days: string[],
  rows: RawDailyCountRow[],
): DailyRevenuePoint[] {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.value)]));
  return days.map((date) => ({
    date,
    label: formatShortDayLabel(date),
    amount: byDay.get(date) ?? 0,
  }));
}

export async function getPlayerDashboard(
  playerId: string,
): Promise<PlayerDashboardStats> {
  await syncBookingLifecycles();
  const ctx = buildDashboardTimeContext();

  const [
    statusGroups,
    upcomingBookings,
    awaitingPayment,
    awaitingReviewTurfs,
    reviewAgg,
    spentAgg,
    recentRows,
    dailyBookingRows,
  ] = await Promise.all([
    prisma.booking.groupBy({
      by: ["status"],
      where: { playerId },
      _count: { _all: true },
    }),
    prisma.booking.count({
      where: {
        playerId,
        status: BookingStatus.CONFIRMED,
        ...ctx.upcomingDateFilter,
      },
    }),
    prisma.booking.count({
      where: {
        playerId,
        status: BookingStatus.APPROVED,
        paymentStatus: { in: [PaymentStatus.UNPAID, PaymentStatus.FAILED] },
      },
    }),
    prisma.booking.findMany({
      where: {
        playerId,
        status: BookingStatus.COMPLETED,
        turf: {
          reviews: {
            none: { playerId },
          },
        },
      },
      distinct: ["turfId"],
      select: { turfId: true },
    }),
    prisma.review.aggregate({
      where: { playerId },
      _count: { _all: true },
      _avg: { rating: true },
    }),
    prisma.payment.aggregate({
      where: {
        booking: { playerId },
        status: PaymentAttemptStatus.SUCCESS,
      },
      _sum: { amount: true },
    }),
    prisma.booking.findMany({
      where: { playerId },
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.$queryRaw<RawDailyCountRow[]>`
      SELECT
        to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS "day",
        COUNT(*)::int AS "value"
      FROM "Booking"
      WHERE "playerId" = ${playerId}
        AND "createdAt" >= ${ctx.windowStartUtc}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
  ]);

  const bookingsByStatus = formatStatusCounts(statusGroups);
  const countByStatus = new Map(
    bookingsByStatus.map((item) => [item.status, item.count]),
  );
  const totalBookings = bookingsByStatus.reduce(
    (sum, item) => sum + item.count,
    0,
  );
  const reviewsGivenCount = reviewAgg._count._all;
  const averageRatingGiven =
    reviewsGivenCount > 0 && reviewAgg._avg.rating !== null
      ? Math.round(reviewAgg._avg.rating * 10) / 10
      : null;

  return {
    totalBookings,
    upcomingBookings,
    completedBookings: countByStatus.get(BookingStatus.COMPLETED) ?? 0,
    totalSpent: spentAgg._sum.amount ?? 0,
    pendingApprovals: countByStatus.get(BookingStatus.PENDING_APPROVAL) ?? 0,
    awaitingPayment,
    awaitingReview: awaitingReviewTurfs.length,
    reviewsGivenCount,
    averageRatingGiven,
    recentBookings: recentRows.map((row) => serializeBooking(row, Role.PLAYER)),
    bookingsByStatus,
    last7Days: fill7DayBookings(ctx.last7Days, dailyBookingRows),
  };
}

export async function getOwnerDashboard(
  ownerId: string,
): Promise<OwnerDashboardStats> {
  await syncBookingLifecycles();
  const ctx = buildDashboardTimeContext();

  const [
    turfGroups,
    bookingStatusGroups,
    upcomingBookings,
    earnedAgg,
    thisMonthAgg,
    recentRows,
    dailyRevenueRows,
    topTurfs,
  ] = await Promise.all([
    prisma.turf.groupBy({
      by: ["status"],
      where: { ownerId },
      _count: { _all: true },
    }),
    prisma.booking.groupBy({
      by: ["status"],
      where: { turf: { ownerId } },
      _count: { _all: true },
    }),
    prisma.booking.count({
      where: {
        turf: { ownerId },
        status: BookingStatus.CONFIRMED,
        ...ctx.upcomingDateFilter,
      },
    }),
    prisma.payment.aggregate({
      where: {
        booking: { turf: { ownerId } },
        status: PaymentAttemptStatus.SUCCESS,
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        booking: { turf: { ownerId } },
        status: PaymentAttemptStatus.SUCCESS,
        OR: [
          { paidAt: { gte: ctx.monthStartUtc } },
          { paidAt: null, createdAt: { gte: ctx.monthStartUtc } },
        ],
      },
      _sum: { amount: true },
    }),
    prisma.booking.findMany({
      where: { turf: { ownerId } },
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.$queryRaw<RawDailyCountRow[]>`
      SELECT
        to_char((COALESCE(p."paidAt", p."createdAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS "day",
        COALESCE(SUM(p."amount"), 0)::int AS "value"
      FROM "Payment" p
      INNER JOIN "Booking" b ON p."bookingId" = b."id"
      INNER JOIN "Turf" t ON b."turfId" = t."id"
      WHERE t."ownerId" = ${ownerId}
        AND p."status" = 'SUCCESS'
        AND COALESCE(p."paidAt", p."createdAt") >= ${ctx.windowStartUtc}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.$queryRaw<TopTurfItem[]>`
      SELECT
        t."id" AS "turfId",
        t."name" AS "name",
        COUNT(DISTINCT b."id")::int AS "bookings",
        COALESCE(SUM(CASE WHEN p."status" = 'SUCCESS' THEN p."amount" ELSE 0 END), 0)::int AS "earned"
      FROM "Turf" t
      LEFT JOIN "Booking" b ON b."turfId" = t."id"
      LEFT JOIN "Payment" p ON p."bookingId" = b."id"
      WHERE t."ownerId" = ${ownerId}
      GROUP BY t."id", t."name"
      ORDER BY "earned" DESC, "bookings" DESC, t."name" ASC
      LIMIT 5
    `,
  ]);

  const turfByStatus = new Map(
    turfGroups.map((row) => [row.status, row._count._all]),
  );
  const totalTurfs = turfGroups.reduce((sum, row) => sum + row._count._all, 0);

  const bookingsByStatus = formatStatusCounts(bookingStatusGroups);
  const countByStatus = new Map(
    bookingsByStatus.map((item) => [item.status, item.count]),
  );
  const totalBookings = bookingsByStatus.reduce(
    (sum, item) => sum + item.count,
    0,
  );

  return {
    totalTurfs,
    approvedTurfs: turfByStatus.get(TurfStatus.APPROVED) ?? 0,
    pendingTurfs: turfByStatus.get(TurfStatus.PENDING) ?? 0,
    totalBookings,
    pendingRequests: countByStatus.get(BookingStatus.PENDING_APPROVAL) ?? 0,
    upcomingBookings,
    totalEarned: earnedAgg._sum.amount ?? 0,
    thisMonthEarned: thisMonthAgg._sum.amount ?? 0,
    recentBookings: recentRows.map((row) =>
      serializeBooking(row, Role.TURF_OWNER),
    ),
    bookingsByStatus,
    revenueLast7Days: fill7DayRevenue(ctx.last7Days, dailyRevenueRows),
    topTurfs: topTurfs.map((row) => ({
      turfId: row.turfId,
      name: row.name,
      bookings: Number(row.bookings),
      earned: Number(row.earned),
    })),
  };
}

export async function getAdminDashboard(): Promise<AdminDashboardStats> {
  await syncBookingLifecycles();
  const ctx = buildDashboardTimeContext();

  const [
    userGroups,
    turfGroups,
    bookingStatusGroups,
    paymentAgg,
    recentBookingRows,
    recentPaymentRows,
    dailyRevenueRows,
  ] = await Promise.all([
    prisma.user.groupBy({
      by: ["role", "status"],
      _count: { _all: true },
    }),
    prisma.turf.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.booking.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: { status: PaymentAttemptStatus.SUCCESS },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.booking.findMany({
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.payment.findMany({
      include: PAYMENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.$queryRaw<RawDailyCountRow[]>`
      SELECT
        to_char((COALESCE("paidAt", "createdAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS "day",
        COALESCE(SUM("amount"), 0)::int AS "value"
      FROM "Payment"
      WHERE "status" = 'SUCCESS'
        AND COALESCE("paidAt", "createdAt") >= ${ctx.windowStartUtc}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
  ]);

  let totalUsers = 0;
  let blockedUsers = 0;
  const roleTotals = new Map<Role, number>();
  for (const row of userGroups) {
    const count = row._count._all;
    totalUsers += count;
    if (row.status === UserStatus.BLOCKED) {
      blockedUsers += count;
    }
    roleTotals.set(row.role, (roleTotals.get(row.role) ?? 0) + count);
  }

  const usersByRole: RoleCountItem[] = ROLE_ORDER.map((role) => ({
    role,
    count: roleTotals.get(role) ?? 0,
  }));

  const turfByStatus = new Map(
    turfGroups.map((row) => [row.status, row._count._all]),
  );
  const totalTurfs = turfGroups.reduce((sum, row) => sum + row._count._all, 0);

  const bookingsByStatus = formatStatusCounts(bookingStatusGroups);
  const totalBookings = bookingsByStatus.reduce(
    (sum, item) => sum + item.count,
    0,
  );

  return {
    totalUsers,
    totalPlayers: roleTotals.get(Role.PLAYER) ?? 0,
    totalOwners: roleTotals.get(Role.TURF_OWNER) ?? 0,
    blockedUsers,
    totalTurfs,
    pendingTurfs: turfByStatus.get(TurfStatus.PENDING) ?? 0,
    totalBookings,
    totalRevenue: paymentAgg._sum.amount ?? 0,
    successPayments: paymentAgg._count._all,
    recentBookings: recentBookingRows.map((row) =>
      serializeBooking(row, Role.ADMIN),
    ),
    recentPayments: recentPaymentRows.map((row) =>
      serializePayment(row, Role.ADMIN),
    ),
    bookingsByStatus,
    revenueLast7Days: fill7DayRevenue(ctx.last7Days, dailyRevenueRows),
    usersByRole,
  };
}
