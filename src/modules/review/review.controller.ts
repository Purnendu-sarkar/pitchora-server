import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type {
  CreateReviewInput,
  ListTurfReviewsQuery,
  UpdateReviewInput,
} from "./review.schema.js";
import {
  createTurfReview,
  deleteReview,
  getReviewEligibility,
  listTurfReviews,
  updateReview,
} from "./review.service.js";

export async function getTurfReviewsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { slug } = req.validatedParams as { slug: string };
  const query = req.validatedQuery as ListTurfReviewsQuery;
  const result = await listTurfReviews(slug, query, req.user?.id);

  sendSuccess(res, {
    message: "Reviews retrieved successfully",
    data: result,
  });
}

export async function getReviewEligibilityHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { slug } = req.validatedParams as { slug: string };
  const result = await getReviewEligibility(req.user!.id, slug);

  sendSuccess(res, {
    message: "Review eligibility retrieved successfully",
    data: result,
  });
}

export async function createTurfReviewHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { slug } = req.validatedParams as { slug: string };
  const input = req.body as CreateReviewInput;
  const review = await createTurfReview(req.user!.id, slug, input);

  sendSuccess(res, {
    statusCode: 201,
    message: "Review submitted successfully",
    data: review,
  });
}

export async function updateReviewHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const input = req.body as UpdateReviewInput;
  const review = await updateReview(req.user!.id, id, input);

  sendSuccess(res, {
    message: "Review updated successfully",
    data: review,
  });
}

export async function deleteReviewHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const result = await deleteReview(req.user!.id, id);

  sendSuccess(res, {
    message: "Review deleted successfully",
    data: result,
  });
}
