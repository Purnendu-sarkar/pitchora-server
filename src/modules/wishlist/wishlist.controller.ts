import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type { ListWishlistQuery } from "./wishlist.schema.js";
import {
  addToWishlist,
  getWishlistIds,
  listWishlist,
  removeFromWishlist,
} from "./wishlist.service.js";

export async function getWishlistHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListWishlistQuery;
  const { turfs, meta } = await listWishlist(req.user!.id, query);

  sendSuccess(res, {
    message: "Wishlist retrieved successfully",
    data: turfs,
    meta,
  });
}

export async function getWishlistIdsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await getWishlistIds(req.user!.id);

  sendSuccess(res, {
    message: "Wishlist IDs retrieved successfully",
    data: result,
  });
}

export async function addToWishlistHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { turfId } = req.validatedParams as { turfId: string };
  const result = await addToWishlist(req.user!.id, turfId);

  sendSuccess(res, {
    message: "Turf added to wishlist",
    data: result,
  });
}

export async function removeFromWishlistHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { turfId } = req.validatedParams as { turfId: string };
  const result = await removeFromWishlist(req.user!.id, turfId);

  sendSuccess(res, {
    message: "Turf removed from wishlist",
    data: result,
  });
}
