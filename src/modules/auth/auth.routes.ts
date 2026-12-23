import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authRateLimiter } from "../../middlewares/rate-limit.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  googleAuth,
  googleCallback,
  login,
  logout,
  me,
  register,
} from "./auth.controller.js";
import { loginSchema, registerSchema } from "./auth.schema.js";

const authRouter = Router();

authRouter.post(
  "/register",
  authRateLimiter,
  validate(registerSchema),
  asyncHandler(register),
);
authRouter.post(
  "/login",
  authRateLimiter,
  validate(loginSchema),
  asyncHandler(login),
);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, asyncHandler(me));
authRouter.get("/google", googleAuth);
authRouter.get("/google/callback", asyncHandler(googleCallback));

export { authRouter };
