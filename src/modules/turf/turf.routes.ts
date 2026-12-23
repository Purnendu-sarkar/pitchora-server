import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate, optionalAuthenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { uploadTurfImages } from "../../middlewares/upload.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { getAvailabilityHandler } from "../booking/booking.controller.js";
import { turfAvailabilitySchema } from "../booking/booking.schema.js";
import {
  createTurfReviewHandler,
  getReviewEligibilityHandler,
  getTurfReviewsHandler,
} from "../review/review.controller.js";
import {
  createReviewSchema,
  listTurfReviewsSchema,
  turfReviewSlugParamSchema,
} from "../review/review.schema.js";
import {
  createTurfHandler,
  deleteTurfHandler,
  deleteTurfImageHandler,
  getMyTurf,
  getMyTurfs,
  getPublicTurf,
  getPublicTurfs,
  updateTurfHandler,
  uploadTurfImagesHandler,
  verifyUploadPreconditions,
} from "./turf.controller.js";
import {
  createTurfSchema,
  deleteTurfImageSchema,
  getPublicTurfSchema,
  listMyTurfsSchema,
  listPublicTurfsSchema,
  turfIdParamSchema,
  updateTurfSchema,
} from "./turf.schema.js";

const turfRouter = Router();

// Register /mine routes before /:slug so "mine" is never matched as a slug
turfRouter.get(
  "/mine",
  authenticate,
  authorize(Role.TURF_OWNER),
  validate(listMyTurfsSchema),
  asyncHandler(getMyTurfs),
);
turfRouter.get(
  "/mine/:id",
  authenticate,
  authorize(Role.TURF_OWNER),
  validate(turfIdParamSchema),
  asyncHandler(getMyTurf),
);

turfRouter.get("/", validate(listPublicTurfsSchema), asyncHandler(getPublicTurfs));
turfRouter.get(
  "/:slug/availability",
  validate(turfAvailabilitySchema),
  asyncHandler(getAvailabilityHandler),
);
turfRouter.get(
  "/:slug/reviews/eligibility",
  authenticate,
  authorize(Role.PLAYER),
  validate(turfReviewSlugParamSchema),
  asyncHandler(getReviewEligibilityHandler),
);
turfRouter.get(
  "/:slug/reviews",
  optionalAuthenticate,
  validate(listTurfReviewsSchema),
  asyncHandler(getTurfReviewsHandler),
);
turfRouter.post(
  "/:slug/reviews",
  authenticate,
  authorize(Role.PLAYER),
  validate(createReviewSchema),
  asyncHandler(createTurfReviewHandler),
);
turfRouter.get("/:slug", validate(getPublicTurfSchema), asyncHandler(getPublicTurf));

turfRouter.post(
  "/",
  authenticate,
  authorize(Role.TURF_OWNER),
  validate(createTurfSchema),
  asyncHandler(createTurfHandler),
);
turfRouter.patch(
  "/:id",
  authenticate,
  authorize(Role.TURF_OWNER),
  validate(updateTurfSchema),
  asyncHandler(updateTurfHandler),
);
turfRouter.delete(
  "/:id",
  authenticate,
  authorize(Role.TURF_OWNER, Role.ADMIN),
  validate(turfIdParamSchema),
  asyncHandler(deleteTurfHandler),
);

turfRouter.post(
  "/:id/images",
  authenticate,
  authorize(Role.TURF_OWNER, Role.ADMIN),
  validate(turfIdParamSchema),
  asyncHandler(verifyUploadPreconditions),
  uploadTurfImages,
  asyncHandler(uploadTurfImagesHandler),
);
turfRouter.delete(
  "/:id/images/:imageId",
  authenticate,
  authorize(Role.TURF_OWNER, Role.ADMIN),
  validate(deleteTurfImageSchema),
  asyncHandler(deleteTurfImageHandler),
);

export { turfRouter };
