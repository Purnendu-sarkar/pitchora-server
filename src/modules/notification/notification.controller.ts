import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type { ListNotificationsQuery } from "./notification.schema.js";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notification.service.js";

export async function getNotificationsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListNotificationsQuery;
  const { notifications, meta } = await listNotifications(req.user!.id, query);

  sendSuccess(res, {
    message: "Notifications retrieved successfully",
    data: notifications,
    meta,
  });
}

export async function getUnreadCountHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await getUnreadNotificationCount(req.user!.id);

  sendSuccess(res, {
    message: "Unread count retrieved successfully",
    data: result,
  });
}

export async function markNotificationReadHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const notification = await markNotificationRead(req.user!.id, id);

  sendSuccess(res, {
    message: "Notification marked as read",
    data: notification,
  });
}

export async function markAllNotificationsReadHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await markAllNotificationsRead(req.user!.id);

  sendSuccess(res, {
    message: "All notifications marked as read",
    data: result,
  });
}
