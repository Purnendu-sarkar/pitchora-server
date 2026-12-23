import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  deleteReviewHandler,
  updateReviewHandler,
} from "./review.controller.js";
import { reviewIdParamSchema, updateReviewSchema } from "./review.schema.js";

const reviewRouter = Router();

reviewRouter.use(authenticate, authorize(Role.PLAYER));

reviewRouter.patch(
  "/:id",
  validate(updateReviewSchema),
  asyncHandler(updateReviewHandler),
);

reviewRouter.delete(
  "/:id",
  validate(reviewIdParamSchema),
  asyncHandler(deleteReviewHandler),
);

export { reviewRouter };
