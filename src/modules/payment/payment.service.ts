import {
  BookingStatus,
  NotificationType,
  PaymentAttemptStatus,
  PaymentStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { formatDbDateToYmd } from "../../utils/dhaka-time.js";
import { expireStaleBookings } from "../booking/booking.service.js";
import type { PaginationMeta } from "../turf/turf.service.js";
import {
  buildOwnerBookingConfirmedEmail,
  buildPlayerPaymentConfirmedEmail,
} from "./payment.emails.js";
import type {
  AdminListPaymentsQuery,
  ListPaymentsQuery,
} from "./payment.schema.js";
import {
  PAYMENT_INCLUDE,
  serializePayment,
  type SerializedPayment,
} from "./payment.serializer.js";
import {
  ensureSslcommerzConfigured,
  initiateSslcommerzSession,
  validateSslcommerzTransaction,
} from "./sslcommerz.service.js";

export interface PaginatedPaymentsResult {
  payments: SerializedPayment[];
  meta: PaginationMeta;
}

export interface OwnerPaymentsResult extends PaginatedPaymentsResult {
  summary: {
    totalEarned: number;
    successCount: number;
  };
}

export interface AdminPaymentsResult extends PaginatedPaymentsResult {
  summary: {
    totalAmount: number;
    successCount: number;
  };
}

function formatSlotLabel(startHour: number, endHour: number): string {
  const formatPart = (h: number) => {
    const norm = ((h % 24) + 24) % 24;
    const period = norm >= 12 ? "PM" : "AM";
    const display = norm % 12 === 0 ? 12 : norm % 12;
    return `${display}:00 ${period}`;
  };
  return `${formatPart(startHour)}–${formatPart(endHour)}`;
}

export async function initiatePayment(playerId: string, bookingId: string) {
  await expireStaleBookings();

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      player: {
        select: { id: true, name: true, email: true, phone: true },
      },
      turf: {
        select: { id: true, name: true, address: true, city: true },
      },
    },
  });

  if (!booking || booking.playerId !== playerId) {
    throw new ApiError(404, "Booking not found");
  }

  if (booking.status === BookingStatus.EXPIRED) {
    throw new ApiError(400, "Payment window expired, please book again");
  }

  if (booking.status !== BookingStatus.APPROVED) {
    throw new ApiError(
      400,
      `Payment is only available for APPROVED bookings (current: ${booking.status})`,
    );
  }

  if (
    booking.paymentStatus !== PaymentStatus.UNPAID &&
    booking.paymentStatus !== PaymentStatus.FAILED
  ) {
    throw new ApiError(
      400,
      `Booking payment cannot be initiated (payment status: ${booking.paymentStatus})`,
    );
  }

  if (
    booking.holdExpiresAt &&
    booking.holdExpiresAt.getTime() < Date.now()
  ) {
    throw new ApiError(400, "Payment window expired, please book again");
  }

  ensureSslcommerzConfigured();

  const shortBooking = booking.id.slice(-8).toUpperCase();
  const transactionId = `PITCHORA-${shortBooking}-${Date.now()}`;

  const payment = await prisma.payment.create({
    data: {
      bookingId: booking.id,
      provider: "SSLCOMMERZ",
      transactionId,
      amount: booking.totalPrice,
      status: PaymentAttemptStatus.INITIATED,
    },
  });

  const bookingDate = formatDbDateToYmd(booking.bookingDate);
  const slotLabel = formatSlotLabel(booking.startHour, booking.endHour);

  try {
    const session = await initiateSslcommerzSession({
      transactionId,
      amount: booking.totalPrice,
      productName: `${booking.turf.name} (${bookingDate} ${slotLabel})`,
      customerName: booking.player.name,
      customerEmail: booking.player.email,
      customerAddress: booking.turf.address,
      customerCity: booking.turf.city || "Dhaka",
      customerPhone: booking.player.phone || "01700000000",
    });

    return {
      gatewayUrl: session.gatewayUrl,
      transactionId,
    };
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Gateway initialization failed";

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentAttemptStatus.FAILED,
        gatewayResponse: { error: reason },
      },
    });

    throw new ApiError(
      502,
      "Payment gateway is temporarily unavailable. Please try again.",
    );
  }
}

export async function validateAndConfirmPayment(params: {
  tranId?: string;
  valId?: string;
  rawCallback?: Record<string, unknown>;
}): Promise<{ confirmed: boolean; bookingId?: string }> {
  const { tranId, valId, rawCallback } = params;
  if (!tranId) {
    return { confirmed: false };
  }

  const payment = await prisma.payment.findUnique({
    where: { transactionId: tranId },
    include: {
      booking: {
        include: {
          player: { select: { id: true, name: true, email: true } },
          turf: {
            select: {
              id: true,
              name: true,
              area: true,
              ownerId: true,
              owner: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  });

  if (!payment) {
    return { confirmed: false };
  }

  // Already confirmed — idempotent no-op
  if (
    payment.status === PaymentAttemptStatus.SUCCESS &&
    payment.booking.paymentStatus === PaymentStatus.PAID &&
    (payment.booking.status === BookingStatus.CONFIRMED ||
      payment.booking.status === BookingStatus.COMPLETED)
  ) {
    return { confirmed: true, bookingId: payment.bookingId };
  }

  if (!valId) {
    if (payment.status === PaymentAttemptStatus.INITIATED) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentAttemptStatus.FAILED,
          gatewayResponse: {
            error: "Missing val_id in callback",
            callback: rawCallback ?? null,
          } as Prisma.InputJsonValue,
        },
      });
    }
    return { confirmed: false, bookingId: payment.bookingId };
  }

  let validationPayload: Awaited<
    ReturnType<typeof validateSslcommerzTransaction>
  >;
  try {
    validationPayload = await validateSslcommerzTransaction(valId);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Validation request failed";
    if (payment.status === PaymentAttemptStatus.INITIATED) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentAttemptStatus.FAILED,
          gatewayResponse: {
            error: message,
            valId,
          } as Prisma.InputJsonValue,
        },
      });
    }
    return { confirmed: false, bookingId: payment.bookingId };
  }

  const validStatuses = new Set(["VALID", "VALIDATED"]);
  const validatedAmount = Number(
    validationPayload.amount ?? validationPayload.currency_amount,
  );
  const validatedCurrency =
    validationPayload.currency_type ?? validationPayload.currency;

  const isSignatureMatch =
    typeof validationPayload.status === "string" &&
    validStatuses.has(validationPayload.status) &&
    validationPayload.tran_id === payment.transactionId &&
    Number.isFinite(validatedAmount) &&
    Math.round(validatedAmount) === payment.amount &&
    validatedCurrency === "BDT";

  if (
    !isSignatureMatch ||
    payment.booking.status !== BookingStatus.APPROVED
  ) {
    if (payment.status === PaymentAttemptStatus.INITIATED) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentAttemptStatus.FAILED,
          gatewayResponse: validationPayload as Prisma.InputJsonValue,
        },
      });
    }
    return { confirmed: false, bookingId: payment.bookingId };
  }

  const now = new Date();
  const bookingDate = formatDbDateToYmd(payment.booking.bookingDate);
  const slotLabel = formatSlotLabel(
    payment.booking.startHour,
    payment.booking.endHour,
  );

  const txResult = await prisma.$transaction(async (tx) => {
    const claim = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: PaymentAttemptStatus.INITIATED,
      },
      data: {
        status: PaymentAttemptStatus.SUCCESS,
        paidAt: now,
        gatewayResponse: validationPayload as Prisma.InputJsonValue,
      },
    });

    if (claim.count === 0) {
      return { newlyConfirmed: false };
    }

    await tx.booking.update({
      where: { id: payment.bookingId },
      data: {
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        holdExpiresAt: null,
      },
    });

    await tx.notification.createMany({
      data: [
        {
          userId: payment.booking.playerId,
          type: NotificationType.PAYMENT_SUCCESS,
          title: "Payment successful, booking confirmed",
          message: `Your slot at ${payment.booking.turf.name} on ${bookingDate} (${slotLabel}) is confirmed.`,
          link: "/dashboard/player/bookings",
        },
        {
          userId: payment.booking.turf.ownerId,
          type: NotificationType.PAYMENT_SUCCESS,
          title: "New confirmed booking",
          message: `${payment.booking.player.name} paid BDT ${payment.amount.toLocaleString("en-US")} for ${payment.booking.turf.name} on ${bookingDate} (${slotLabel}).`,
          link: "/dashboard/owner/bookings",
        },
      ],
    });

    return { newlyConfirmed: true };
  });

  if (txResult.newlyConfirmed) {
    const playerEmail = buildPlayerPaymentConfirmedEmail({
      recipientName: payment.booking.player.name,
      counterpartName: payment.booking.turf.owner.name,
      turfName: payment.booking.turf.name,
      area: payment.booking.turf.area,
      bookingDate,
      slotLabel,
      amountTaka: payment.amount,
      transactionId: payment.transactionId,
    });
    const ownerEmail = buildOwnerBookingConfirmedEmail({
      recipientName: payment.booking.turf.owner.name,
      counterpartName: payment.booking.player.name,
      turfName: payment.booking.turf.name,
      area: payment.booking.turf.area,
      bookingDate,
      slotLabel,
      amountTaka: payment.amount,
      transactionId: payment.transactionId,
    });

    await Promise.all([
      sendMail({ to: payment.booking.player.email, ...playerEmail }),
      sendMail({ to: payment.booking.turf.owner.email, ...ownerEmail }),
    ]);
  }

  return { confirmed: true, bookingId: payment.bookingId };
}

export async function recordFailOrCancelCallback(params: {
  tranId?: string;
  attemptStatus: "FAILED" | "CANCELLED";
  rawCallback?: Record<string, unknown>;
}): Promise<{ bookingId?: string }> {
  const { tranId, attemptStatus, rawCallback } = params;
  if (!tranId) {
    return {};
  }

  const payment = await prisma.payment.findUnique({
    where: { transactionId: tranId },
    select: { id: true, bookingId: true, status: true },
  });

  if (!payment) {
    return {};
  }

  if (payment.status === PaymentAttemptStatus.INITIATED) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status:
          attemptStatus === "CANCELLED"
            ? PaymentAttemptStatus.CANCELLED
            : PaymentAttemptStatus.FAILED,
        gatewayResponse: (rawCallback ?? null) as Prisma.InputJsonValue,
      },
    });
  }

  return { bookingId: payment.bookingId };
}

export async function listPlayerPayments(
  playerId: string,
  query: ListPaymentsQuery,
): Promise<PaginatedPaymentsResult> {
  const { page, limit } = query;
  const where: Prisma.PaymentWhereInput = {
    booking: { playerId },
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: PAYMENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    payments: rows.map((row) => serializePayment(row, Role.PLAYER)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function listOwnerPayments(
  ownerId: string,
  query: ListPaymentsQuery,
): Promise<OwnerPaymentsResult> {
  const { page, limit } = query;
  const where: Prisma.PaymentWhereInput = {
    booking: { turf: { ownerId } },
  };
  const skip = (page - 1) * limit;

  const [rows, total, successAgg] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: PAYMENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: {
        ...where,
        status: PaymentAttemptStatus.SUCCESS,
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  return {
    payments: rows.map((row) => serializePayment(row, Role.TURF_OWNER)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    summary: {
      totalEarned: successAgg._sum.amount ?? 0,
      successCount: successAgg._count._all,
    },
  };
}

export async function listAdminPayments(
  query: AdminListPaymentsQuery,
): Promise<AdminPaymentsResult> {
  const { status, search, page, limit } = query;
  const where: Prisma.PaymentWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { transactionId: { contains: search, mode: "insensitive" } },
            {
              booking: {
                player: { email: { contains: search, mode: "insensitive" } },
              },
            },
          ],
        }
      : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total, successAgg] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: PAYMENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: {
        ...where,
        status: PaymentAttemptStatus.SUCCESS,
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  return {
    payments: rows.map((row) => serializePayment(row, Role.ADMIN)),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    summary: {
      totalAmount: successAgg._sum.amount ?? 0,
      successCount: successAgg._count._all,
    },
  };
}
