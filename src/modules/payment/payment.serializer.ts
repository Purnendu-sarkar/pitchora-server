import { Role, type Prisma } from "@prisma/client";
import { formatDbDateToYmd } from "../../utils/dhaka-time.js";

export const PAYMENT_INCLUDE = {
  booking: {
    select: {
      id: true,
      bookingDate: true,
      startHour: true,
      endHour: true,
      totalPrice: true,
      status: true,
      paymentStatus: true,
      playerId: true,
      turf: {
        select: {
          id: true,
          name: true,
          slug: true,
          area: true,
          ownerId: true,
        },
      },
      player: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.PaymentInclude;

export type PaymentWithRelations = Prisma.PaymentGetPayload<{
  include: typeof PAYMENT_INCLUDE;
}>;

export interface SerializedPayment {
  id: string;
  bookingId: string;
  provider: string;
  transactionId: string;
  amount: number;
  status: PaymentWithRelations["status"];
  paidAt: Date | null;
  createdAt: Date;
  booking: {
    id: string;
    bookingDate: string;
    startHour: number;
    endHour: number;
    totalPrice: number;
    status: PaymentWithRelations["booking"]["status"];
    paymentStatus: PaymentWithRelations["booking"]["paymentStatus"];
    turf: {
      id: string;
      name: string;
      slug: string;
      area: string;
    };
    player?: {
      id: string;
      name: string;
      email?: string;
    };
  };
}

export function serializePayment(
  payment: PaymentWithRelations,
  viewerRole: Role,
): SerializedPayment {
  return {
    id: payment.id,
    bookingId: payment.bookingId,
    provider: payment.provider,
    transactionId: payment.transactionId,
    amount: payment.amount,
    status: payment.status,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    booking: {
      id: payment.booking.id,
      bookingDate: formatDbDateToYmd(payment.booking.bookingDate),
      startHour: payment.booking.startHour,
      endHour: payment.booking.endHour,
      totalPrice: payment.booking.totalPrice,
      status: payment.booking.status,
      paymentStatus: payment.booking.paymentStatus,
      turf: {
        id: payment.booking.turf.id,
        name: payment.booking.turf.name,
        slug: payment.booking.turf.slug,
        area: payment.booking.turf.area,
      },
      ...(viewerRole === Role.ADMIN
        ? {
            player: {
              id: payment.booking.player.id,
              name: payment.booking.player.name,
              email: payment.booking.player.email,
            },
          }
        : viewerRole === Role.TURF_OWNER
          ? {
              player: {
                id: payment.booking.player.id,
                name: payment.booking.player.name,
              },
            }
          : {}),
    },
  };
}
