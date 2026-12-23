import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  addToWishlistHandler,
  getWishlistHandler,
  getWishlistIdsHandler,
  removeFromWishlistHandler,
} from "./wishlist.controller.js";
import {
  listWishlistSchema,
  wishlistTurfParamSchema,
} from "./wishlist.schema.js";

const wishlistRouter = Router();

wishlistRouter.use(authenticate, authorize(Role.PLAYER));

wishlistRouter.get(
  "/",
  validate(listWishlistSchema),
  asyncHandler(getWishlistHandler),
);

// Register /ids before /:turfId
wishlistRouter.get("/ids", asyncHandler(getWishlistIdsHandler));

wishlistRouter.post(
  "/:turfId",
  validate(wishlistTurfParamSchema),
  asyncHandler(addToWishlistHandler),
);

wishlistRouter.delete(
  "/:turfId",
  validate(wishlistTurfParamSchema),
  asyncHandler(removeFromWishlistHandler),
);

export { wishlistRouter };
