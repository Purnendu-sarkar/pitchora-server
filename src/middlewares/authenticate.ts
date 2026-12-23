import { UserStatus } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../utils/api-error.js";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "../utils/jwt.js";

const GENERIC_AUTH_ERROR = "Authentication required";

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    if (!token) {
      next(new ApiError(401, GENERIC_AUTH_ERROR));
      return;
    }

    let userId: string;
    try {
      ({ sub: userId } = verifyAuthToken(token));
    } catch {
      next(new ApiError(401, GENERIC_AUTH_ERROR));
      return;
    }

    // Load fresh role and status from DB so role changes and blocks apply immediately
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });

    if (!user) {
      next(new ApiError(401, GENERIC_AUTH_ERROR));
      return;
    }

    if (user.status === UserStatus.BLOCKED) {
      next(
        new ApiError(403, "Your account is blocked. Please contact support."),
      );
      return;
    }

    req.user = {
      id: user.id,
      role: user.role,
      status: user.status,
    };

    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    if (!token) {
      next();
      return;
    }

    let userId: string;
    try {
      ({ sub: userId } = verifyAuthToken(token));
    } catch {
      next();
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });

    if (user && user.status !== UserStatus.BLOCKED) {
      req.user = {
        id: user.id,
        role: user.role,
        status: user.status,
      };
    }

    next();
  } catch (error) {
    next(error);
  }
}
