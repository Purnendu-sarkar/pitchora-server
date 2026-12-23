import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  approveBookingHandler,
  cancelBookingHandler,
  completeBookingHandler,
  createBookingHandler,
  getBookingByIdHandler,
  getMyBookingsHandler,
  getOwnerBookingsHandler,
  rejectBookingHandler,
} from "./booking.controller.js";
import { downloadBookingInvoiceHandler } from "../payment/payment.controller.js";
import {
  bookingActionReasonSchema,
  bookingIdParamSchema,
  createBookingSchema,
  listMyBookingsSchema,
  listOwnerBookingsSchema,
} from "./booking.schema.js";

const bookingRouter = Router();

bookingRouter.use(authenticate);

// Register /mine and /owner before /:id so they are never treated as booking IDs
bookingRouter.get(
  "/mine",
  authorize(Role.PLAYER),
  validate(listMyBookingsSchema),
  asyncHandler(getMyBookingsHandler),
);
bookingRouter.get(
  "/owner",
  authorize(Role.TURF_OWNER),
  validate(listOwnerBookingsSchema),
  asyncHandler(getOwnerBookingsHandler),
);

bookingRouter.post(
  "/",
  authorize(Role.PLAYER),
  validate(createBookingSchema),
  asyncHandler(createBookingHandler),
);
bookingRouter.get(
  "/:id/invoice",
  validate(bookingIdParamSchema),
  asyncHandler(downloadBookingInvoiceHandler),
);
bookingRouter.get(
  "/:id",
  validate(bookingIdParamSchema),
  asyncHandler(getBookingByIdHandler),
);
bookingRouter.patch(
  "/:id/approve",
  authorize(Role.TURF_OWNER),
  validate(bookingIdParamSchema),
  asyncHandler(approveBookingHandler),
);
bookingRouter.patch(
  "/:id/reject",
  authorize(Role.TURF_OWNER),
  validate(bookingActionReasonSchema),
  asyncHandler(rejectBookingHandler),
);
bookingRouter.patch(
  "/:id/cancel",
  validate(bookingActionReasonSchema),
  asyncHandler(cancelBookingHandler),
);
bookingRouter.patch(
  "/:id/complete",
  authorize(Role.TURF_OWNER, Role.ADMIN),
  validate(bookingIdParamSchema),
  asyncHandler(completeBookingHandler),
);

export { bookingRouter };
