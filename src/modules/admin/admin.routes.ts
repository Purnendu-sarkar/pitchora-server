import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { getAdminBookingsHandler } from "../booking/booking.controller.js";
import { adminListBookingsSchema } from "../booking/booking.schema.js";
import { getAdminPaymentsHandler } from "../payment/payment.controller.js";
import { adminListPaymentsSchema } from "../payment/payment.schema.js";
import {
  getAdminTurfs,
  moderateTurfHandler,
} from "../turf/turf.controller.js";
import {
  adminListTurfsSchema,
  moderateTurfSchema,
} from "../turf/turf.schema.js";
import {
  changeUserRole,
  changeUserStatus,
  getUserDetails,
  getUsers,
} from "./admin.controller.js";
import {
  listUsersSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from "./admin.schema.js";

const adminRouter = Router();

adminRouter.use(authenticate, authorize(Role.ADMIN));

adminRouter.get("/users", validate(listUsersSchema), asyncHandler(getUsers));
adminRouter.get(
  "/users/:id/details",
  validate(userIdParamSchema),
  asyncHandler(getUserDetails),
);
adminRouter.patch(
  "/users/:id/role",
  validate(updateUserRoleSchema),
  asyncHandler(changeUserRole),
);
adminRouter.patch(
  "/users/:id/status",
  validate(updateUserStatusSchema),
  asyncHandler(changeUserStatus),
);

adminRouter.get(
  "/turfs",
  validate(adminListTurfsSchema),
  asyncHandler(getAdminTurfs),
);
adminRouter.patch(
  "/turfs/:id/status",
  validate(moderateTurfSchema),
  asyncHandler(moderateTurfHandler),
);

adminRouter.get(
  "/bookings",
  validate(adminListBookingsSchema),
  asyncHandler(getAdminBookingsHandler),
);

adminRouter.get(
  "/payments",
  validate(adminListPaymentsSchema),
  asyncHandler(getAdminPaymentsHandler),
);

export { adminRouter };
