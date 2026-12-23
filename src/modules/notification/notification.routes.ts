import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getNotificationsHandler,
  getUnreadCountHandler,
  markAllNotificationsReadHandler,
  markNotificationReadHandler,
} from "./notification.controller.js";
import {
  listNotificationsSchema,
  notificationIdParamSchema,
} from "./notification.schema.js";

const notificationRouter = Router();

notificationRouter.use(authenticate);

notificationRouter.get(
  "/",
  validate(listNotificationsSchema),
  asyncHandler(getNotificationsHandler),
);

notificationRouter.get(
  "/unread-count",
  asyncHandler(getUnreadCountHandler),
);

// Register /read-all before /:id/read so it is never parsed as an id
notificationRouter.patch(
  "/read-all",
  asyncHandler(markAllNotificationsReadHandler),
);

notificationRouter.patch(
  "/:id/read",
  validate(notificationIdParamSchema),
  asyncHandler(markNotificationReadHandler),
);

export { notificationRouter };
