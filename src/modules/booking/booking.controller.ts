import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type {
  AdminListBookingsQuery,
  BookingActionReasonBody,
  CreateBookingInput,
  ListMyBookingsQuery,
  ListOwnerBookingsQuery,
  TurfAvailabilityQuery,
} from "./booking.schema.js";
import {
  approveBooking,
  cancelBooking,
  completeBooking,
  createBooking,
  getBookingById,
  getTurfAvailability,
  listAdminBookings,
  listOwnerBookings,
  listPlayerBookings,
  rejectBooking,
} from "./booking.service.js";

export async function getAvailabilityHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { slug } = req.validatedParams as { slug: string };
  const { date } = req.validatedQuery as TurfAvailabilityQuery;
  const result = await getTurfAvailability(slug, date);

  sendSuccess(res, {
    message: "Turf availability retrieved successfully",
    data: result,
  });
}

export async function createBookingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const input = req.body as CreateBookingInput;
  const booking = await createBooking(req.user!.id, input);

  sendSuccess(res, {
    statusCode: 201,
    message: "Booking request submitted for owner approval",
    data: booking,
  });
}

export async function getMyBookingsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListMyBookingsQuery;
  const { bookings, meta } = await listPlayerBookings(req.user!.id, query);

  sendSuccess(res, {
    message: "Your bookings retrieved successfully",
    data: bookings,
    meta,
  });
}

export async function getOwnerBookingsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListOwnerBookingsQuery;
  const { bookings, meta } = await listOwnerBookings(req.user!.id, query);

  sendSuccess(res, {
    message: "Owner bookings retrieved successfully",
    data: bookings,
    meta,
  });
}

export async function getBookingByIdHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const booking = await getBookingById(
    { id: req.user!.id, role: req.user!.role },
    id,
  );

  sendSuccess(res, {
    message: "Booking retrieved successfully",
    data: booking,
  });
}

export async function approveBookingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const booking = await approveBooking(req.user!.id, id);

  sendSuccess(res, {
    message: "Booking approved; waiting for player payment",
    data: booking,
  });
}

export async function rejectBookingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const { reason } = req.body as BookingActionReasonBody;
  const booking = await rejectBooking(req.user!.id, id, reason);

  sendSuccess(res, {
    message: "Booking rejected",
    data: booking,
  });
}

export async function cancelBookingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const { reason } = req.body as BookingActionReasonBody;
  const booking = await cancelBooking(
    { id: req.user!.id, role: req.user!.role },
    id,
    reason,
  );

  sendSuccess(res, {
    message: "Booking cancelled",
    data: booking,
  });
}

export async function completeBookingHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const booking = await completeBooking(
    { id: req.user!.id, role: req.user!.role },
    id,
  );

  sendSuccess(res, {
    message: "Booking marked as completed",
    data: booking,
  });
}

export async function getAdminBookingsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as AdminListBookingsQuery;
  const { bookings, meta } = await listAdminBookings(query);

  sendSuccess(res, {
    message: "Admin bookings retrieved successfully",
    data: bookings,
    meta,
  });
}
