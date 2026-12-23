import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const turfReviewSlugParamSchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1, "Turf slug is required"),
  }),
});

export const listTurfReviewsSchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1, "Turf slug is required"),
  }),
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

export const createReviewSchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1, "Turf slug is required"),
  }),
  body: z
    .object({
      rating: z
        .number()
        .int("Rating must be a whole number")
        .min(1, "Rating must be at least 1")
        .max(5, "Rating must be at most 5"),
      comment: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .max(500, "Comment must be at most 500 characters")
          .optional(),
      ),
    })
    .strict(),
});

export const updateReviewSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Review ID is required"),
  }),
  body: z
    .object({
      rating: z
        .number()
        .int("Rating must be a whole number")
        .min(1, "Rating must be at least 1")
        .max(5, "Rating must be at most 5")
        .optional(),
      comment: z
        .preprocess((value) => {
          if (value === null) return null;
          if (typeof value === "string" && value.trim() === "") return null;
          return value;
        }, z.string().trim().max(500, "Comment must be at most 500 characters").nullable().optional()),
    })
    .strict()
    .refine(
      (data) => data.rating !== undefined || data.comment !== undefined,
      "Provide rating or comment to update",
    ),
});

export const reviewIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Review ID is required"),
  }),
});

export type ListTurfReviewsQuery = z.infer<
  typeof listTurfReviewsSchema
>["query"];
export type CreateReviewInput = z.infer<typeof createReviewSchema>["body"];
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>["body"];
