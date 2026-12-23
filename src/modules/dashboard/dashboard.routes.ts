import { Role } from "@prisma/client";
import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  getAdminDashboardHandler,
  getOwnerDashboardHandler,
  getPlayerDashboardHandler,
} from "./dashboard.controller.js";

const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get(
  "/player",
  authorize(Role.PLAYER),
  asyncHandler(getPlayerDashboardHandler),
);

dashboardRouter.get(
  "/owner",
  authorize(Role.TURF_OWNER),
  asyncHandler(getOwnerDashboardHandler),
);

dashboardRouter.get(
  "/admin",
  authorize(Role.ADMIN),
  asyncHandler(getAdminDashboardHandler),
);

export { dashboardRouter };
