import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type {
  ListUsersQuery,
  UpdateUserRoleBody,
  UpdateUserStatusBody,
} from "./admin.schema.js";
import {
  getAdminUserDetails,
  listUsers,
  updateUserRole,
  updateUserStatus,
} from "./admin.service.js";

export async function getUsers(req: Request, res: Response): Promise<void> {
  const query = req.validatedQuery as ListUsersQuery;
  const result = await listUsers(query);

  sendSuccess(res, {
    message: "Users retrieved successfully",
    data: result,
  });
}

export async function getUserDetails(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const details = await getAdminUserDetails(id);

  sendSuccess(res, {
    message: "User details retrieved successfully",
    data: details,
  });
}

export async function changeUserRole(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const { role } = req.body as UpdateUserRoleBody;
  const user = await updateUserRole(id, role, req.user!.id);

  sendSuccess(res, {
    message: "User role updated successfully",
    data: { user },
  });
}

export async function changeUserStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const { status } = req.body as UpdateUserStatusBody;
  const user = await updateUserStatus(id, status, req.user!.id);

  sendSuccess(res, {
    message: "User status updated successfully",
    data: { user },
  });
}
