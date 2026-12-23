import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import {
  getAdminDashboard,
  getOwnerDashboard,
  getPlayerDashboard,
} from "./dashboard.service.js";

export async function getPlayerDashboardHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const stats = await getPlayerDashboard(req.user!.id);

  sendSuccess(res, {
    message: "Player dashboard stats retrieved successfully",
    data: stats,
  });
}

export async function getOwnerDashboardHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const stats = await getOwnerDashboard(req.user!.id);

  sendSuccess(res, {
    message: "Owner dashboard stats retrieved successfully",
    data: stats,
  });
}

export async function getAdminDashboardHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const stats = await getAdminDashboard();

  sendSuccess(res, {
    message: "Admin dashboard stats retrieved successfully",
    data: stats,
  });
}
