import { BookingStatus } from "@prisma/client";
import { z } from "zod";
import { isValidYmdDate } from "../../utils/dhaka-time.js";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const dateStringSchema = z
  .string()
  .trim()
  .refine(isValidYmdDate, "Date must be a valid YYYY-MM-DD value");

const bookingStatusEnum = z.enum([
  BookingStatus.PENDING_APPROVAL,
  BookingStatus.APPROVED,
  BookingStatus.CONFIRMED,
  BookingStatus.COMPLETED,
  BookingStatus.REJECTED,
  BookingStatus.CANCELLED,
  BookingStatus.EXPIRED,
]);

export const turfAvailabilitySchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1, "Turf slug is required"),
  }),
  query: z.object({
    date: dateStringSchema,
  }),
});

export const createBookingSchema = z.object({
  body: z
    .object({
      turfSlug: z.string().trim().min(1, "Turf slug is required"),
      bookingDate: dateStringSchema,
      startHour: z
        .number()
        .int("Start hour must be an integer")
        .min(0, "Start hour must be between 0 and 23")
        .max(23, "Start hour must be between 0 and 23"),
      teamName: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .min(2, "Team name must be at least 2 characters")
          .max(80, "Team name must be at most 80 characters")
          .optional(),
      ),
      note: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .max(500, "Note must be at most 500 characters")
          .optional(),
      ),
    })
    .strict(),
});

export const listMyBookingsSchema = z.object({
  query: z.object({
    status: z.preprocess(emptyToUndefined, bookingStatusEnum.optional()),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(10),
    ),
  }),
});

export const listOwnerBookingsSchema = z.object({
  query: z.object({
    status: z.preprocess(emptyToUndefined, bookingStatusEnum.optional()),
    date: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(10),
    ),
  }),
});

export const adminListBookingsSchema = z.object({
  query: z.object({
    status: z.preprocess(emptyToUndefined, bookingStatusEnum.optional()),
    search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(10),
    ),
  }),
});

export const bookingIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Booking ID is required"),
  }),
});

export const bookingActionReasonSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Booking ID is required"),
  }),
  body: z
    .object({
      reason: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .min(3, "Reason must be at least 3 characters")
          .max(500, "Reason must be at most 500 characters")
          .optional(),
      ),
    })
    .strict()
    .default({}),
});

export type TurfAvailabilityQuery = z.infer<
  typeof turfAvailabilitySchema
>["query"];
export type CreateBookingInput = z.infer<typeof createBookingSchema>["body"];
export type ListMyBookingsQuery = z.infer<
  typeof listMyBookingsSchema
>["query"];
export type ListOwnerBookingsQuery = z.infer<
  typeof listOwnerBookingsSchema
>["query"];
export type AdminListBookingsQuery = z.infer<
  typeof adminListBookingsSchema
>["query"];
export type BookingActionReasonBody = z.infer<
  typeof bookingActionReasonSchema
>["body"];
