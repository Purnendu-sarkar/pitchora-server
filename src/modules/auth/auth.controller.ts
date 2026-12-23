import { UserStatus } from "@prisma/client";
import crypto from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { sendSuccess } from "../../utils/api-response.js";
import {
  clearAuthCookie,
  clearGoogleStateCookie,
  GOOGLE_STATE_COOKIE_NAME,
  setAuthCookie,
  setGoogleStateCookie,
  signAuthToken,
} from "../../utils/jwt.js";
import { serializeUser } from "../../utils/serialize-user.js";
import type { LoginInput, RegisterInput } from "./auth.schema.js";
import { getCurrentUser, loginUser, registerUser } from "./auth.service.js";
import {
  buildGoogleAuthUrl,
  ensureGoogleConfigured,
  exchangeCodeForTokens,
  fetchGoogleUserInfo,
  findOrCreateGoogleUser,
} from "./google.service.js";

function statesMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) {
    return false;
  }

  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufA, bufB);
}

export async function register(req: Request, res: Response): Promise<void> {
  const input = req.body as RegisterInput;
  const user = await registerUser(input);
  const token = signAuthToken(user.id);
  setAuthCookie(res, token);

  sendSuccess(res, {
    statusCode: 201,
    message: "Account created successfully",
    data: { user },
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = req.body as LoginInput;
  const user = await loginUser(input);
  const token = signAuthToken(user.id);
  setAuthCookie(res, token);

  sendSuccess(res, {
    message: "Logged in successfully",
    data: { user },
  });
}

export function logout(_req: Request, res: Response): void {
  clearAuthCookie(res);
  sendSuccess(res, {
    message: "Logged out successfully",
  });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await getCurrentUser(req.user!.id);
  sendSuccess(res, {
    message: "Current user retrieved",
    data: { user },
  });
}

export function googleAuth(_req: Request, res: Response): void {
  ensureGoogleConfigured();

  const state = crypto.randomBytes(24).toString("hex");
  setGoogleStateCookie(res, state);
  res.redirect(buildGoogleAuthUrl(state));
}

export async function googleCallback(
  req: Request,
  res: Response,
): Promise<void> {
  ensureGoogleConfigured();

  const queryState =
    typeof req.query.state === "string" ? req.query.state : undefined;
  const cookieState = req.cookies?.[GOOGLE_STATE_COOKIE_NAME] as
    | string
    | undefined;
  clearGoogleStateCookie(res);

  if (!statesMatch(queryState, cookieState)) {
    res.redirect(`${env.CLIENT_URL}/login?error=google_state`);
    return;
  }

  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  if (!code || typeof req.query.error === "string") {
    res.redirect(`${env.CLIENT_URL}/login?error=google_failed`);
    return;
  }

  try {
    const accessToken = await exchangeCodeForTokens(code);
    const profile = await fetchGoogleUserInfo(accessToken);

    if (profile.email_verified !== true || !profile.email || !profile.sub) {
      res.redirect(`${env.CLIENT_URL}/login?error=google_email_unverified`);
      return;
    }

    const user = await findOrCreateGoogleUser({
      ...profile,
      sub: profile.sub,
      email: profile.email,
    });

    if (user.status === UserStatus.BLOCKED) {
      res.redirect(`${env.CLIENT_URL}/login?error=account_blocked`);
      return;
    }

    const token = signAuthToken(user.id);
    setAuthCookie(res, token);
    serializeUser(user);
    res.redirect(`${env.CLIENT_URL}/dashboard`);
  } catch (error) {
    console.error("Google OAuth callback error:", error);
    res.redirect(`${env.CLIENT_URL}/login?error=google_failed`);
  }
}
