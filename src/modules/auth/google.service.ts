import { Role } from "@prisma/client";
import { env, isGoogleOAuthConfigured } from "../../config/env.js";
import { buildWelcomeEmail } from "../../lib/email-templates.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { SAFE_USER_SELECT, type SafeUser } from "../../utils/serialize-user.js";

interface GoogleTokenResponse {
  access_token?: string;
}

export interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export function ensureGoogleConfigured(): void {
  if (!isGoogleOAuthConfigured) {
    throw new ApiError(503, "Google login is not configured");
  }
}

export function buildGoogleAuthUrl(state: string): string {
  ensureGoogleConfigured();

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: env.GOOGLE_REDIRECT_URI!,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<string> {
  ensureGoogleConfigured();

  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID!,
    client_secret: env.GOOGLE_CLIENT_SECRET!,
    redirect_uri: env.GOOGLE_REDIRECT_URI!,
    grant_type: "authorization_code",
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error(`Google token exchange failed with ${response.status}`);
  }

  const data = (await response.json()) as GoogleTokenResponse;
  if (!data.access_token) {
    throw new Error("Google token response missing access_token");
  }

  return data.access_token;
}

export async function fetchGoogleUserInfo(
  accessToken: string,
): Promise<GoogleUserInfo> {
  const response = await fetch(
    "https://www.googleapis.com/oauth2/v3/userinfo",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Google userinfo request failed with ${response.status}`);
  }

  return (await response.json()) as GoogleUserInfo;
}

export async function findOrCreateGoogleUser(
  profile: Required<Pick<GoogleUserInfo, "sub" | "email">> & GoogleUserInfo,
): Promise<SafeUser> {
  const normalizedEmail = profile.email.trim().toLowerCase();

  const existingByGoogleId = await prisma.user.findUnique({
    where: { googleId: profile.sub },
    select: SAFE_USER_SELECT,
  });

  if (existingByGoogleId) {
    return existingByGoogleId;
  }

  const existingByEmail = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: SAFE_USER_SELECT,
  });

  if (existingByEmail) {
    // Link Google account while preserving existing role and passwordHash
    return prisma.user.update({
      where: { id: existingByEmail.id },
      data: {
        googleId: profile.sub,
        avatarUrl: existingByEmail.avatarUrl ?? profile.picture ?? null,
      },
      select: SAFE_USER_SELECT,
    });
  }

  const fallbackName = normalizedEmail.split("@")[0] || "Pitchora Player";

  const createdUser = await prisma.user.create({
    data: {
      name: profile.name?.trim() || fallbackName,
      email: normalizedEmail,
      googleId: profile.sub,
      avatarUrl: profile.picture ?? null,
      passwordHash: null,
      role: Role.PLAYER,
    },
    select: SAFE_USER_SELECT,
  });

  // Send welcome email only on initial Google sign-up, never on repeat login or account link
  const welcomeEmail = buildWelcomeEmail({
    name: createdUser.name,
    role: createdUser.role,
  });
  void sendMail({ to: createdUser.email, ...welcomeEmail });

  return createdUser;
}
