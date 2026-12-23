import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const listNotificationsSchema = z.object({
  query: z.object({
    unreadOnly: z.preprocess(
      (value) => {
        if (value === undefined || value === "") return undefined;
        if (value === true || value === "true") return true;
        if (value === false || value === "false") return false;
        return value;
      },
      z.boolean().optional(),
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

export const notificationIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Notification ID is required"),
  }),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsSchema
>["query"];
