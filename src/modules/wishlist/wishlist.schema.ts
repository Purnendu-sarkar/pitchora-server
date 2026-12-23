import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const listWishlistSchema = z.object({
  query: z.object({
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(9),
    ),
  }),
});

export const wishlistTurfParamSchema = z.object({
  params: z.object({
    turfId: z.string().trim().min(1, "Turf ID is required"),
  }),
});

export type ListWishlistQuery = z.infer<typeof listWishlistSchema>["query"];
