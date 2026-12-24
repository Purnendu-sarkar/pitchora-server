import {
  BookingStatus,
  PaymentStatus,
  Prisma,
  Role,
  TurfStatus,
} from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import {
  addDaysToYmd,
  dhakaSlotStartUtc,
  formatDbDateToYmd,
  getDhakaNow,
  parseDateOnlyToUtc,
} from "../../utils/dhaka-time.js";
import {
  notifyBookingApproved,
  notifyBookingCancelled,
  notifyBookingCompleted,
  notifyBookingRejected,
  notifyBookingRequest,
} from "../notification/notification.service.js";
import type { PaginationMeta } from "../turf/turf.service.js";
import type {
  AdminListBookingsQuery,
  CreateBookingInput,
  ListMyBookingsQuery,
  ListOwnerBookingsQuery,
} from "./booking.schema.js";
import {
  BOOKING_INCLUDE,
  serializeBooking,
  type SerializedBooking,
} from "./booking.serializer.js";

const PENDING_HOLD_MS = 6 * 60 * 60 * 1000;
const APPROVED_PAYMENT_HOLD_MS = 30 * 60 * 1000;
const MAX_ADVANCE_BOOKING_DAYS = 30;

export type AvailabilitySlotStatus = "AVAILABLE" | "BOOKED" | "PAST";

export interface AvailabilitySlot {
  startHour: number;
  endHour: number;
  pricePerHour: number;
  status: AvailabilitySlotStatus;
}

export interface TurfAvailabilityResult {
  date: string;
  slots: AvailabilitySlot[];
}

export interface PaginatedBookingsResult {
  bookings: SerializedBooking[];
  meta: PaginationMeta;
}

interface Actor {
  id: string;
  role: Role;
}

function buildSlotKey(
  turfId: string,
  dateStr: string,
  startHour: number,
): string {
  return `${turfId}:${dateStr}:${startHour}`;
}

function formatHourShort(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const period = normalized >= 12 ? "PM" : "AM";
  const display = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${display}:00 ${period}`;
}

export async function expireStaleBookings(): Promise<number> {
  const now = new Date();

  const result = await prisma.booking.updateMany({
    where: {
      holdExpiresAt: { not: null, lt: now },
      OR: [
        { status: BookingStatus.PENDING_APPROVAL },
        {
          status: BookingStatus.APPROVED,
          paymentStatus: {
            in: [
              PaymentStatus.UNPAID,
              PaymentStatus.PENDING,
              PaymentStatus.FAILED,
            ],
          },
        },
      ],
    },
    data: {
      status: BookingStatus.EXPIRED,
      slotKey: null,
    },
  });

  return result.count;
}

export async function autoCompletePastBookings(): Promise<number> {
  const now = new Date();
  const dhakaNow = getDhakaNow(now);
  const todayUtc = parseDateOnlyToUtc(dhakaNow.dateStr);

  const candidates = await prisma.booking.findMany({
    where: {
      status: BookingStatus.CONFIRMED,
      OR: [
        { bookingDate: { lt: todayUtc } },
        { bookingDate: todayUtc, endHour: { lte: dhakaNow.hour } },
      ],
    },
    select: {
      id: true,
      playerId: true,
      turf: {
        select: {
          name: true,
        },
      },
    },
  });

  if (candidates.length === 0) {
    return 0;
  }

  let completedCount = 0;

  for (const candidate of candidates) {
    const transitioned = await prisma.$transaction(async (tx) => {
      // Transition guard ensures concurrent requests never fire duplicate notifications
      const updated = await tx.booking.updateMany({
        where: {
          id: candidate.id,
          status: BookingStatus.CONFIRMED,
        },
        data: {
          status: BookingStatus.COMPLETED,
          completedAt: now,
        },
      });

      if (updated.count === 1) {
        await notifyBookingCompleted(
          {
            playerId: candidate.playerId,
            turfName: candidate.turf.name,
          },
          tx,
        );
        return 1;
      }
      return 0;
    });

    completedCount += transitioned;
  }

  return completedCount;
}

export async function syncBookingLifecycles(): Promise<void> {
  await expireStaleBookings();
  await autoCompletePastBookings();
}

export async function getTurfAvailability(
  slug: string,
  dateStr: string,
): Promise<TurfAvailabilityResult> {
  await syncBookingLifecycles();

  const dhakaNow = getDhakaNow();
  if (dateStr < dhakaNow.dateStr) {
    throw new ApiError(400, "Cannot check availability for a past date");
  }

  const turf = await prisma.turf.findFirst({
    where: { slug, status: TurfStatus.APPROVED },
    select: {
      id: true,
      pricePerHour: true,
      openingHour: true,
      closingHour: true,
    },
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  const activeBookings = await prisma.booking.findMany({
    where: {
      turfId: turf.id,
      bookingDate: parseDateOnlyToUtc(dateStr),
      slotKey: { not: null },
    },
    select: { startHour: true },
  });

  const bookedHours = new Set(activeBookings.map((item) => item.startHour));
  const isToday = dateStr === dhakaNow.dateStr;

  const slots: AvailabilitySlot[] = [];
  for (let hour = turf.openingHour; hour < turf.closingHour; hour += 1) {
    let status: AvailabilitySlotStatus = "AVAILABLE";
    if (isToday && hour <= dhakaNow.hour) {
      status = "PAST";
    } else if (bookedHours.has(hour)) {
      status = "BOOKED";
    }

    slots.push({
      startHour: hour,
      endHour: hour + 1,
      pricePerHour: turf.pricePerHour,
      status,
    });
  }

  return { date: dateStr, slots };
}

export async function createBooking(
  playerId: string,
  input: CreateBookingInput,
): Promise<SerializedBooking> {
  await syncBookingLifecycles();

  const dhakaNow = getDhakaNow();
  const maxDateStr = addDaysToYmd(dhakaNow.dateStr, MAX_ADVANCE_BOOKING_DAYS);

  if (input.bookingDate < dhakaNow.dateStr) {
    throw new ApiError(400, "Cannot book a slot on a past date");
  }

  if (input.bookingDate > maxDateStr) {
    throw new ApiError(
      400,
      `Bookings can only be requested up to ${MAX_ADVANCE_BOOKING_DAYS} days ahead`,
    );
  }

  const turf = await prisma.turf.findFirst({
    where: { slug: input.turfSlug, status: TurfStatus.APPROVED },
    select: {
      id: true,
      name: true,
      ownerId: true,
      pricePerHour: true,
      openingHour: true,
      closingHour: true,
    },
  });

  if (!turf) {
    throw new ApiError(404, "Turf not found");
  }

  if (
    input.startHour < turf.openingHour ||
    input.startHour >= turf.closingHour
  ) {
    throw new ApiError(
      400,
      `Selected hour must be between ${turf.openingHour}:00 and ${turf.closingHour - 1}:00`,
    );
  }

  const now = new Date();
  const slotStartUtc = dhakaSlotStartUtc(input.bookingDate, input.startHour);
  if (
    (input.bookingDate === dhakaNow.dateStr &&
      input.startHour <= dhakaNow.hour) ||
    slotStartUtc.getTime() <= now.getTime()
  ) {
    throw new ApiError(400, "Cannot book a slot that has already passed");
  }

  const slotKey = buildSlotKey(turf.id, input.bookingDate, input.startHour);
  const holdExpiresAt = new Date(
    Math.min(now.getTime() + PENDING_HOLD_MS, slotStartUtc.getTime()),
  );

  try {
    const created = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          playerId,
          turfId: turf.id,
          bookingDate: parseDateOnlyToUtc(input.bookingDate),
          startHour: input.startHour,
          endHour: input.startHour + 1,
          pricePerHour: turf.pricePerHour,
          totalPrice: turf.pricePerHour,
          status: BookingStatus.PENDING_APPROVAL,
          paymentStatus: PaymentStatus.UNPAID,
          slotKey,
          teamName: input.teamName ?? null,
          note: input.note ?? null,
          holdExpiresAt,
        },
        include: BOOKING_INCLUDE,
      });

      await notifyBookingRequest(
        {
          ownerId: turf.ownerId,
          turfName: turf.name,
          playerName: booking.player.name,
          bookingDate: input.bookingDate,
          slotLabel: formatHourShort(input.startHour),
        },
        tx,
      );

      return booking;
    });

    return serializeBooking(created, Role.PLAYER);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ApiError(409, "This slot was just booked by someone else");
    }
    throw error;
  }
}

export async function listPlayerBookings(
  playerId: string,
  query: ListMyBookingsQuery,
): Promise<PaginatedBookingsResult> {
  await syncBookingLifecycles();

  const { status, page, limit } = query;
  const where: Prisma.BookingWhereInput = {
    playerId,
    ...(status ? { status } : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.booking.count({ where }),
  ]);

  const turfIds = Array.from(new Set(rows.map((row) => row.turfId)));
  const playerReviews =
    turfIds.length > 0
      ? await prisma.review.findMany({
          where: {
            playerId,
            turfId: { in: turfIds },
          },
          select: {
            id: true,
            turfId: true,
            rating: true,
            comment: true,
          },
        })
      : [];

  const reviewByTurf = new Map(
    playerReviews.map((review) => [
      review.turfId,
      { id: review.id, rating: review.rating, comment: review.comment },
    ]),
  );

  return {
    bookings: rows.map((row) =>
      serializeBooking(row, Role.PLAYER, reviewByTurf.get(row.turfId) ?? null),
    ),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function listOwnerBookings(
  ownerId: string,
  query: ListOwnerBookingsQuery,
): Promise<PaginatedBookingsResult> {
  await syncBookingLifecycles();

  const { status, date, page, limit } = query;
  const where: Prisma.BookingWhereInput = {
    turf: { ownerId },
    ...(status ? { status } : {}),
    ...(date ? { bookingDate: parseDateOnlyToUtc(date) } : {}),
  };
  const skip = (page - 1) * limit;

  const conditions: Prisma.Sql[] = [Prisma.sql`t."ownerId" = ${ownerId}`];
  if (status) {
    conditions.push(Prisma.sql`b."status" = ${status}::"BookingStatus"`);
  }
  if (date) {
    conditions.push(
      Prisma.sql`b."bookingDate" = ${parseDateOnlyToUtc(date)}::date`,
    );
  }
  const whereSql = Prisma.join(conditions, " AND ");

  const [orderedIdRows, total] = await Promise.all([
    prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT b."id"
      FROM "Booking" b
      INNER JOIN "Turf" t ON t."id" = b."turfId"
      WHERE ${whereSql}
      ORDER BY
        CASE WHEN b."status" = 'PENDING_APPROVAL'::"BookingStatus" THEN 0 ELSE 1 END ASC,
        b."bookingDate" ASC,
        b."startHour" ASC
      LIMIT ${limit}
      OFFSET ${skip}
    `),
    prisma.booking.count({ where }),
  ]);

  if (orderedIdRows.length === 0) {
    return {
      bookings: [],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  const orderedIds = orderedIdRows.map((row) => row.id);
  const rows = await prisma.booking.findMany({
    where: { id: { in: orderedIds } },
    include: BOOKING_INCLUDE,
  });

  const byId = new Map(rows.map((row) => [row.id, row]));
  const orderedRows = orderedIds
    .map((id) => byId.get(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

  return {
    bookings: orderedRows.map((row) => serializeBooking(row, Role.TURF_OWNER)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getBookingById(
  actor: Actor,
  bookingId: string,
): Promise<SerializedBooking> {
  await syncBookingLifecycles();

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: BOOKING_INCLUDE,
  });

  if (!booking) {
    throw new ApiError(404, "Booking not found");
  }

  const isPlayer = booking.playerId === actor.id;
  const isOwner = booking.turf.ownerId === actor.id;
  const isAdmin = actor.role === Role.ADMIN;

  if (!isPlayer && !isOwner && !isAdmin) {
    throw new ApiError(404, "Booking not found");
  }

  const viewerRole = isAdmin
    ? Role.ADMIN
    : isOwner
      ? Role.TURF_OWNER
      : Role.PLAYER;

  const turfReview =
    viewerRole === Role.PLAYER
      ? await prisma.review.findUnique({
          where: {
            playerId_turfId: {
              playerId: actor.id,
              turfId: booking.turfId,
            },
          },
          select: {
            id: true,
            rating: true,
            comment: true,
          },
        })
      : null;

  return serializeBooking(booking, viewerRole, turfReview);
}

export async function approveBooking(
  ownerId: string,
  bookingId: string,
): Promise<SerializedBooking> {
  await syncBookingLifecycles();

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id: bookingId },
      include: BOOKING_INCLUDE,
    });

    if (!existing) {
      throw new ApiError(404, "Booking not found");
    }

    if (existing.turf.ownerId !== ownerId) {
      throw new ApiError(
        403,
        "You do not have permission to approve this booking",
      );
    }

    if (existing.status !== BookingStatus.PENDING_APPROVAL) {
      throw new ApiError(
        400,
        `Cannot approve a booking with status ${existing.status}`,
      );
    }

    if (existing.holdExpiresAt && existing.holdExpiresAt.getTime() < now.getTime()) {
      throw new ApiError(400, "Cannot approve an expired booking");
    }

    const bookingDateStr = formatDbDateToYmd(existing.bookingDate);
    const slotStartUtc = dhakaSlotStartUtc(bookingDateStr, existing.startHour);
    const paymentHoldExpiresAt = new Date(
      Math.min(
        now.getTime() + APPROVED_PAYMENT_HOLD_MS,
        slotStartUtc.getTime(),
      ),
    );

    const booking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.APPROVED,
        approvedAt: now,
        holdExpiresAt: paymentHoldExpiresAt,
      },
      include: BOOKING_INCLUDE,
    });

    await notifyBookingApproved(
      {
        playerId: existing.playerId,
        turfName: existing.turf.name,
        bookingDate: bookingDateStr,
        slotLabel: formatHourShort(existing.startHour),
      },
      tx,
    );

    return booking;
  });

  return serializeBooking(updated, Role.TURF_OWNER);
}

export async function rejectBooking(
  ownerId: string,
  bookingId: string,
  reason?: string,
): Promise<SerializedBooking> {
  await syncBookingLifecycles();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id: bookingId },
      include: BOOKING_INCLUDE,
    });

    if (!existing) {
      throw new ApiError(404, "Booking not found");
    }

    if (existing.turf.ownerId !== ownerId) {
      throw new ApiError(
        403,
        "You do not have permission to reject this booking",
      );
    }

    if (existing.status !== BookingStatus.PENDING_APPROVAL) {
      throw new ApiError(
        400,
        `Cannot reject a booking with status ${existing.status}`,
      );
    }

    const booking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.REJECTED,
        slotKey: null,
        cancelReason: reason ?? null,
      },
      include: BOOKING_INCLUDE,
    });

    const bookingDateStr = formatDbDateToYmd(existing.bookingDate);
    await notifyBookingRejected(
      {
        playerId: existing.playerId,
        turfName: existing.turf.name,
        bookingDate: bookingDateStr,
        slotLabel: formatHourShort(existing.startHour),
        reason,
      },
      tx,
    );

    return booking;
  });

  return serializeBooking(updated, Role.TURF_OWNER);
}

export async function cancelBooking(
  actor: Actor,
  bookingId: string,
  reason?: string,
): Promise<SerializedBooking> {
  await syncBookingLifecycles();

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id: bookingId },
      include: BOOKING_INCLUDE,
    });

    if (!existing) {
      throw new ApiError(404, "Booking not found");
    }

    const isAdmin = actor.role === Role.ADMIN;
    const isOwner = existing.turf.ownerId === actor.id;
    const isPlayer = existing.playerId === actor.id;

    if (!isAdmin && !isOwner && !isPlayer) {
      throw new ApiError(
        403,
        "You do not have permission to cancel this booking",
      );
    }

    const terminalStatuses: BookingStatus[] = [
      BookingStatus.COMPLETED,
      BookingStatus.REJECTED,
      BookingStatus.CANCELLED,
      BookingStatus.EXPIRED,
    ];
    if (terminalStatuses.includes(existing.status)) {
      throw new ApiError(
        400,
        `Cannot cancel a booking with status ${existing.status}`,
      );
    }

    if (
      isPlayer &&
      !isAdmin &&
      !isOwner &&
      existing.status === BookingStatus.CONFIRMED
    ) {
      throw new ApiError(
        400,
        "Cannot cancel a CONFIRMED booking as player. Contact the turf owner.",
      );
    }

    const nextPaymentStatus =
      existing.status === BookingStatus.CONFIRMED &&
      existing.paymentStatus === PaymentStatus.PAID
        ? PaymentStatus.REFUNDED
        : existing.paymentStatus;

    const booking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.CANCELLED,
        paymentStatus: nextPaymentStatus,
        cancelledAt: now,
        slotKey: null,
        cancelReason: reason ?? null,
      },
      include: BOOKING_INCLUDE,
    });

    const bookingDateStr = formatDbDateToYmd(existing.bookingDate);
    const slotText = `${bookingDateStr} at ${formatHourShort(existing.startHour)}`;

    await notifyBookingCancelled(
      {
        actorRole: actor.role,
        playerId: existing.playerId,
        playerName: existing.player.name,
        ownerId: existing.turf.ownerId,
        turfName: existing.turf.name,
        slotText,
        reason,
      },
      tx,
    );

    return booking;
  });

  return serializeBooking(updated, actor.role);
}

export async function completeBooking(
  actor: Actor,
  bookingId: string,
): Promise<SerializedBooking> {
  await expireStaleBookings();

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.booking.findUnique({
      where: { id: bookingId },
      include: BOOKING_INCLUDE,
    });

    if (!existing) {
      throw new ApiError(404, "Booking not found");
    }

    if (actor.role !== Role.ADMIN && existing.turf.ownerId !== actor.id) {
      throw new ApiError(
        403,
        "You do not have permission to complete this booking",
      );
    }

    if (existing.status !== BookingStatus.CONFIRMED) {
      throw new ApiError(
        400,
        `Cannot complete a booking with status ${existing.status}`,
      );
    }

    const bookingDateStr = formatDbDateToYmd(existing.bookingDate);
    const slotEndUtc = dhakaSlotStartUtc(bookingDateStr, existing.endHour);
    if (now.getTime() < slotEndUtc.getTime()) {
      throw new ApiError(
        400,
        "Booking can only be marked completed after the slot has ended",
      );
    }

    const booking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.COMPLETED,
        completedAt: now,
      },
      include: BOOKING_INCLUDE,
    });

    await notifyBookingCompleted(
      {
        playerId: existing.playerId,
        turfName: existing.turf.name,
      },
      tx,
    );

    return booking;
  });

  return serializeBooking(updated, actor.role);
}

export async function listAdminBookings(
  query: AdminListBookingsQuery,
): Promise<PaginatedBookingsResult> {
  await syncBookingLifecycles();

  const { status, search, page, limit } = query;
  const where: Prisma.BookingWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { player: { name: { contains: search, mode: "insensitive" } } },
            { player: { email: { contains: search, mode: "insensitive" } } },
            { turf: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.booking.count({ where }),
  ]);

  return {
    bookings: rows.map((row) => serializeBooking(row, Role.ADMIN)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
