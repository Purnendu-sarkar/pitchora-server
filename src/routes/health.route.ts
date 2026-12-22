import { Router } from "express";
import { sendSuccess } from "../utils/api-response.js";

const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  sendSuccess(res, {
    message: "Pitchora API is running",
    data: {
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  });
});

export { healthRouter };
