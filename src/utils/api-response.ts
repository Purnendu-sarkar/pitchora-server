import type { Response } from "express";

interface SuccessResponseOptions<T> {
  statusCode?: number;
  message: string;
  data?: T;
  meta?: unknown;
}

export function sendSuccess<T>(
  res: Response,
  { statusCode = 200, message, data, meta }: SuccessResponseOptions<T>,
): Response {
  return res.status(statusCode).json({
    success: true,
    message,
    ...(data !== undefined ? { data } : {}),
    ...(meta !== undefined ? { meta } : {}),
  });
}
