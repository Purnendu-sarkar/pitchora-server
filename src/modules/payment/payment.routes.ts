import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getMyPaymentsHandler,
  getOwnerPaymentsHandler,
  initiatePaymentHandler,
  paymentCancelCallbackHandler,
  paymentFailCallbackHandler,
  paymentIpnHandler,
  paymentSuccessCallbackHandler,
} from "./payment.controller.js";
import {
  initiatePaymentSchema,
  listPaymentsSchema,
} from "./payment.schema.js";

const paymentRouter = Router();

// Public SSLCommerz form-encoded POST callbacks and IPN
paymentRouter.post("/success", asyncHandler(paymentSuccessCallbackHandler));
paymentRouter.post("/fail", asyncHandler(paymentFailCallbackHandler));
paymentRouter.post("/cancel", asyncHandler(paymentCancelCallbackHandler));
paymentRouter.post("/ipn", asyncHandler(paymentIpnHandler));

paymentRouter.post(
  "/initiate",
  authenticate,
  authorize(Role.PLAYER),
  validate(initiatePaymentSchema),
  asyncHandler(initiatePaymentHandler),
);

paymentRouter.get(
  "/mine",
  authenticate,
  authorize(Role.PLAYER),
  validate(listPaymentsSchema),
  asyncHandler(getMyPaymentsHandler),
);

paymentRouter.get(
  "/owner",
  authenticate,
  authorize(Role.TURF_OWNER),
  validate(listPaymentsSchema),
  asyncHandler(getOwnerPaymentsHandler),
);

export { paymentRouter };
