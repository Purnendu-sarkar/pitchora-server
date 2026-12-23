import { SportType, TurfStatus } from "@prisma/client";
import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const SORT_VALUES = ["newest", "price_asc", "price_desc", "name_asc"] as const;

const amenitiesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Amenity cannot be empty")
      .max(40, "Amenity must be at most 40 characters"),
  )
  .max(12, "At most 12 amenities are allowed")
  .transform((items) => {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const item of items) {
      const trimmed = item.trim();
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(trimmed);
      }
    }
    return unique;
  });

const turfBaseBody = {
  name: z
    .string()
    .trim()
    .min(3, "Name must be at least 3 characters")
    .max(80, "Name must be at most 80 characters"),
  description: z
    .string()
    .trim()
    .min(30, "Description must be at least 30 characters")
    .max(1000, "Description must be at most 1000 characters"),
  sportType: z.enum([
    SportType.FOOTBALL,
    SportType.CRICKET,
    SportType.BADMINTON,
    SportType.MULTI_SPORT,
  ]),
  area: z
    .string()
    .trim()
    .min(2, "Area is required")
    .max(80, "Area must be at most 80 characters"),
  address: z
    .string()
    .trim()
    .min(5, "Address is required")
    .max(200, "Address must be at most 200 characters"),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(60, "City must be at most 60 characters")
    .optional(),
  pricePerHour: z
    .number()
    .int("Price per hour must be an integer")
    .min(100, "Price per hour must be at least 100 taka")
    .max(20000, "Price per hour must be at most 20000 taka"),
  openingHour: z
    .number()
    .int("Opening hour must be an integer")
    .min(0, "Opening hour must be between 0 and 23")
    .max(23, "Opening hour must be between 0 and 23"),
  closingHour: z
    .number()
    .int("Closing hour must be an integer")
    .min(1, "Closing hour must be between 1 and 24")
    .max(24, "Closing hour must be between 1 and 24"),
  amenities: amenitiesSchema,
};

export const createTurfSchema = z.object({
  body: z
    .object({
      ...turfBaseBody,
      amenities: amenitiesSchema.default([]),
    })
    .strict()
    .refine((data) => data.closingHour > data.openingHour, {
      message: "Closing hour must be after opening hour",
      path: ["closingHour"],
    }),
});

export const updateTurfSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Turf ID is required"),
  }),
  body: z
    .object(turfBaseBody)
    .partial()
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one field must be provided to update",
    })
    .refine(
      (data) =>
        data.openingHour === undefined ||
        data.closingHour === undefined ||
        data.closingHour > data.openingHour,
      {
        message: "Closing hour must be after opening hour",
        path: ["closingHour"],
      },
    ),
});

export const listPublicTurfsSchema = z.object({
  query: z
    .object({
      search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
      area: z.preprocess(emptyToUndefined, z.string().trim().optional()),
      sportType: z.preprocess(
        emptyToUndefined,
        z
          .enum([
            SportType.FOOTBALL,
            SportType.CRICKET,
            SportType.BADMINTON,
            SportType.MULTI_SPORT,
          ])
          .optional(),
      ),
      minPrice: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(0).optional(),
      ),
      maxPrice: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(0).optional(),
      ),
      sort: z.preprocess(
        emptyToUndefined,
        z.enum(SORT_VALUES).default("newest"),
      ),
      page: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1).default(1),
      ),
      limit: z.preprocess(
        emptyToUndefined,
        z.coerce.number().int().min(1).max(50).default(9),
      ),
    })
    .refine(
      (data) =>
        data.minPrice === undefined ||
        data.maxPrice === undefined ||
        data.minPrice <= data.maxPrice,
      {
        message: "minPrice cannot be greater than maxPrice",
        path: ["minPrice"],
      },
    ),
});

export const getPublicTurfSchema = z.object({
  params: z.object({
    slug: z.string().trim().min(1, "Slug is required"),
  }),
});

export const listMyTurfsSchema = z.object({
  query: z.object({
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum([
          TurfStatus.PENDING,
          TurfStatus.APPROVED,
          TurfStatus.REJECTED,
          TurfStatus.SUSPENDED,
        ])
        .optional(),
    ),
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

export const turfIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Turf ID is required"),
  }),
});

export const deleteTurfImageSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Turf ID is required"),
    imageId: z.string().trim().min(1, "Image ID is required"),
  }),
});

export const adminListTurfsSchema = z.object({
  query: z.object({
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum([
          TurfStatus.PENDING,
          TurfStatus.APPROVED,
          TurfStatus.REJECTED,
          TurfStatus.SUSPENDED,
        ])
        .optional(),
    ),
    search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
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

export const moderateTurfSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Turf ID is required"),
  }),
  body: z
    .object({
      status: z.enum([
        TurfStatus.APPROVED,
        TurfStatus.REJECTED,
        TurfStatus.SUSPENDED,
      ]),
      rejectionReason: z.string().trim().optional(),
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.status === TurfStatus.REJECTED) {
        if (!data.rejectionReason || data.rejectionReason.length < 5) {
          ctx.addIssue({
            code: "custom",
            path: ["rejectionReason"],
            message:
              "Rejection reason is required and must be at least 5 characters",
          });
        }
      }
    }),
});

export type CreateTurfInput = z.infer<typeof createTurfSchema>["body"];
export type UpdateTurfInput = z.infer<typeof updateTurfSchema>["body"];
export type ListPublicTurfsQuery = z.infer<
  typeof listPublicTurfsSchema
>["query"];
export type ListMyTurfsQuery = z.infer<typeof listMyTurfsSchema>["query"];
export type AdminListTurfsQuery = z.infer<
  typeof adminListTurfsSchema
>["query"];
export type ModerateTurfInput = z.infer<typeof moderateTurfSchema>["body"];
