import { PaymentAttemptStatus } from "@prisma/client";
import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const initiatePaymentSchema = z.object({
  body: z
    .object({
      bookingId: z.string().trim().min(1, "Booking ID is required"),
    })
    .strict(),
});

export const listPaymentsSchema = z.object({
  query: z.object({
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

export const adminListPaymentsSchema = z.object({
  query: z.object({
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum([
          PaymentAttemptStatus.INITIATED,
          PaymentAttemptStatus.SUCCESS,
          PaymentAttemptStatus.FAILED,
          PaymentAttemptStatus.CANCELLED,
        ])
        .optional(),
    ),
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

export type InitiatePaymentInput = z.infer<
  typeof initiatePaymentSchema
>["body"];
export type ListPaymentsQuery = z.infer<typeof listPaymentsSchema>["query"];
export type AdminListPaymentsQuery = z.infer<
  typeof adminListPaymentsSchema
>["query"];
